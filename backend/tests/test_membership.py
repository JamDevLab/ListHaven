"""Memberships: server-written role/memberCount rows, owner-only delete, departures, backfill pull."""

import sqlite3


from listhaven.app import create_app
from listhaven.db import connect
from listhaven.sync.store import set_membership_tx
from test_api import H1, H2, H3, NOW, Api, api, ch, reasons, statuses  # noqa: F401


def rows(pulled, field):
    return [(c["entity"], c["id"], c["value"], c["hlc"]) for c in pulled["changes"] if c["field"] == field]


def two(api):
    api.push("alice", ch("lists", "l1", "name", "One"), ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "Milk"))
    return api


def test_creating_a_list_writes_owner_role_and_member_count(api):
    api.push("alice", ch("lists", "l1", "name", "One"))
    pulled = api.pull("alice")
    server_hlc = f"{NOW:015d}:00000:server"
    assert rows(pulled, "role") == [("listMembers", "l1:alice", "owner", server_hlc)]
    assert rows(pulled, "memberCount") == [("lists", "l1", 1, server_hlc)]


def test_set_membership_updates_role_count_and_hlc_grows(api):
    api.push("alice", ch("lists", "l1", "name", "One"))
    db = connect(api.db_path)
    set_membership_tx(db, "l1", "bob", "viewer", NOW)
    set_membership_tx(db, "l1", "bob", "editor", NOW)  # same ms: the counter must still grow
    bob = api.pull("bob")
    assert rows(bob, "role") == [("listMembers", "l1:bob", "editor", f"{NOW:015d}:00001:server")]
    assert rows(bob, "memberCount")[0][2] == 2
    set_membership_tx(db, "l1", "bob", None, NOW + 5)
    assert rows(api.pull("bob", since=bob["cursor"]), "role") == [
        ("listMembers", "l1:bob", None, f"{NOW + 5:015d}:00000:server")
    ]
    assert rows(api.pull("alice"), "memberCount")[0][2] == 1
    assert db.execute("SELECT COUNT(*) FROM memberships WHERE user_id='bob'").fetchone()[0] == 0
    db.close()


def test_clients_cannot_write_role_or_member_count(api):
    api.push("alice", ch("lists", "l1", "name", "One"))
    res = api.push("alice", ch("lists", "l1", "memberCount", 9, H3), ch("listMembers", "l1:alice", "role", "viewer", H3))
    assert reasons(res) == ["server-managed", "server-managed"]
    res = api.push("bob", ch("lists", "new", "memberCount", 9, H3))
    assert reasons(res) == ["server-managed"]  # and it does not create the list


def test_repair_writes_rows_for_old_memberships_and_is_idempotent(api):
    api.push("alice", ch("lists", "l1", "name", "One"))
    api.add_member("l1", "bob", "editor")  # raw insert, as older versions did
    assert rows(api.pull("bob"), "role") == []
    create_app(api.db_path, now=lambda: NOW)
    bob = api.pull("bob")
    assert rows(bob, "role")[0][:3] == ("listMembers", "l1:bob", "editor")
    assert rows(bob, "memberCount")[0][2] == 2
    create_app(api.db_path, now=lambda: NOW + 1000)
    assert api.pull("bob") == bob  # nothing new


def test_only_owner_may_delete_or_rename_a_list(api):
    api.push("alice", ch("lists", "l1", "name", "One"))
    api.add_member("l1", "bob", "editor")
    api.add_member("l1", "carol", "viewer")
    assert reasons(api.push("bob", ch("lists", "l1", "deleted", True, H2))) == ["forbidden"]
    # The name belongs to the owner; the others give the list their own name in their member row.
    assert reasons(api.push("bob", ch("lists", "l1", "name", "Renamed", H2))) == ["forbidden"]
    assert statuses(api.push("bob", ch("lists", "l1", "listType", "shopping", H2))) == ["accepted"]
    assert statuses(api.push("carol", ch("listMembers", "l1:carol", "name", "Mine", H2))) == ["accepted"]
    assert reasons(api.push("carol", ch("lists", "l1", "name", "X", H3), ch("tasks", "t1", "listId", "l1", H3))) == [
        "forbidden",
        "forbidden",
    ]
    assert statuses(api.push("alice", ch("lists", "l1", "deleted", True, H2))) == ["accepted"]


def test_departure_reaches_members_of_the_old_list(api):
    two(api)
    api.push("alice", ch("lists", "l2", "name", "Two"))
    api.add_member("l1", "bob", "viewer")
    before = api.pull("bob")
    api.push("alice", ch("tasks", "t1", "listId", "l2", H2))
    pulled = api.pull("bob", since=before["cursor"])
    assert pulled["changes"] == [ch("tasks", "t1", "listId", "l2", H2)]
    assert pulled["cursor"] > before["cursor"] and pulled["more"] is False
    # alice is in both lists: departure plus the task's rows, in seq order and without a gap in paging
    full = api.pull("alice", since=before["cursor"])
    assert ("listId", "l2") in [(c["field"], c["value"]) for c in full["changes"]]
    seen = []
    cursor = before["cursor"]
    while True:
        page = api.pull("alice", since=cursor, limit=1)
        seen += page["changes"]
        cursor = page["cursor"]
        if not page["more"]:
            break
    assert seen == full["changes"]


def test_backfill_pull_returns_only_that_list(api):
    two(api)
    api.push("alice", ch("lists", "l2", "name", "Two"), ch("listGroups", "g1", "name", "G"))
    api.add_member("l1", "bob", "editor")
    api.push("alice", ch("tasks", "t1", "listId", "l2", H2))

    api.user = "alice"
    r = api.client.get("/api/v1/sync/pull", params={"list": "l2", "since": 0})
    assert r.status_code == 200
    body = r.json()
    assert {c["entity"] for c in body["changes"]} <= {"lists", "tasks"}
    assert ("tasks", "t1", "listId") in [(c["entity"], c["id"], c["field"]) for c in body["changes"]]
    assert not any(c["entity"] in ("listMembers", "listGroups") for c in body["changes"])
    paged = api.client.get("/api/v1/sync/pull", params={"list": "l2", "since": 0, "limit": 1}).json()
    assert len(paged["changes"]) == 1 and paged["more"] is True


def test_backfill_pull_needs_membership(api):
    two(api)
    api.user = "bob"
    assert api.client.get("/api/v1/sync/pull", params={"list": "l1"}).status_code == 403
    assert api.client.get("/api/v1/sync/pull", params={"list": "nope"}).status_code == 403
