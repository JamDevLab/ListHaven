"""HTTP seam (push/pull via TestClient) and the two-user authorization seam."""

import sqlite3

import pytest
from fastapi import Request
from fastapi.testclient import TestClient

from listhaven.app import create_app
from listhaven.auth import current_user

NOW = 1_700_000_000_000  # fixed server clock, ms
H1 = "001700000000000:00001:aaa"
H2 = "001700000000000:00002:aaa"
H3 = "001700000000000:00003:aaa"
TOO_FAR = "001700003700000:00000:aaa"  # NOW + 1 h + 100 s


def ch(entity, id_, field, value, hlc=H1):
    return {"entity": entity, "id": id_, "field": field, "value": value, "hlc": hlc}


class Api:
    def __init__(self, tmp_path):
        self.db_path = str(tmp_path / "test.db")
        self.app = create_app(self.db_path, now=lambda: NOW)
        self.user = "alice"
        self.app.dependency_overrides[current_user] = self._current_user
        self.client = TestClient(self.app)

    def _current_user(self, request: Request) -> str:
        request.state.user_id = self.user  # what the real current_user does
        return self.user

    def push(self, user, *changes):
        self.user = user
        r = self.client.post("/api/v1/sync/push", json={"changes": list(changes)})
        assert r.status_code == 200, r.text
        return r.json()["results"]

    def pull(self, user, since=0, limit=None):
        self.user = user
        params = {"since": since, **({"limit": limit} if limit else {})}
        r = self.client.get("/api/v1/sync/pull", params=params)
        assert r.status_code == 200, r.text
        return r.json()

    def add_member(self, list_id, user, role):
        db = sqlite3.connect(self.db_path)
        db.execute("INSERT INTO memberships VALUES (?, ?, ?)", (list_id, user, role))
        db.commit()
        db.close()


@pytest.fixture
def api(tmp_path):
    return Api(tmp_path)


def own(pulled):
    """A pull without the server-written rows (role, memberCount)."""
    return {**pulled, "changes": [c for c in pulled["changes"] if c["field"] not in ("role", "memberCount")]}


def statuses(results):
    return [r["status"] for r in results]


def reasons(results):
    return [r.get("reason") for r in results]


def test_health(api):
    r = api.client.get("/api/v1/health")
    assert r.json()["status"] == "ok"


def test_push_then_pull_roundtrip(api):
    res = api.push(
        "alice",
        ch("lists", "l1", "name", "Groceries"),
        ch("tasks", "t1", "listId", "l1"),
        ch("tasks", "t1", "attrs.quantity", {"n": 2}),
    )
    assert statuses(res) == ["accepted"] * 3
    assert own(api.pull("alice")) == {
        "changes": [
            ch("lists", "l1", "name", "Groceries"),
            ch("tasks", "t1", "listId", "l1"),
            ch("tasks", "t1", "attrs.quantity", {"n": 2}),
        ],
        "cursor": 5,
        "more": False,
    }


def test_retry_and_older_change_are_ignored_without_new_seq(api):
    api.push("alice", ch("lists", "l1", "name", "A", H2))
    res = api.push("alice", ch("lists", "l1", "name", "A", H2), ch("lists", "l1", "name", "B", H1))
    assert statuses(res) == ["ignored", "ignored"]
    pulled = own(api.pull("alice"))
    assert pulled["cursor"] == 3
    assert pulled["changes"] == [ch("lists", "l1", "name", "A", H2)]


def test_newer_change_replaces_and_gets_new_seq(api):
    api.push("alice", ch("lists", "l1", "name", "A", H1), ch("lists", "l1", "color", "red", H1))
    api.push("alice", ch("lists", "l1", "name", "B", H2))
    assert api.pull("alice", since=4) == {"changes": [ch("lists", "l1", "name", "B", H2)], "cursor": 5, "more": False}


def test_paging(api):
    api.push("alice", *[ch("listGroups", "g1", f"f{i}", i) for i in range(5)])
    first = api.pull("alice", limit=2)
    assert [c["field"] for c in first["changes"]] == ["f0", "f1"]
    assert (first["cursor"], first["more"]) == (2, True)
    second = api.pull("alice", since=first["cursor"], limit=2)
    assert [c["field"] for c in second["changes"]] == ["f2", "f3"]
    assert (second["cursor"], second["more"]) == (4, True)
    last = api.pull("alice", since=4, limit=2)
    assert [c["field"] for c in last["changes"]] == ["f4"]
    assert (last["cursor"], last["more"]) == (5, False)
    empty = api.pull("alice", since=5)
    assert empty == {"changes": [], "cursor": 5, "more": False}


@pytest.mark.parametrize(
    "change, reason",
    [
        (ch("widgets", "x", "name", 1), "invalid-entity"),
        ("not an object", "invalid-entity"),
        (ch("listGroups", "bad id!", "name", 1), "invalid-id"),
        (ch("listGroups", "a:b", "name", 1), "invalid-id"),
        (ch("taskStars", "onlyone", "starred", True), "invalid-id"),
        (ch("listGroups", "g1", "1name", 1), "invalid-field"),
        (ch("listGroups", "g1", "attrs.", 1), "invalid-field"),
        (ch("listGroups", "g1", "name", "x" * 102_400), "value-too-large"),
        (ch("listGroups", "g1", "name", 1, "garbage"), "invalid-hlc"),
        (ch("listGroups", "g1", "name", 1, TOO_FAR), "hlc-too-far-ahead"),
        (ch("tasks", "t1", "title", "x"), "unknown-scope"),
        (ch("tasks", "t1", "listId", "no-such-list"), "unknown-scope"),
        (ch("listMembers", "l1:alice", "role", "owner"), "server-managed"),
    ],
)
def test_rejects_invalid_change_but_not_the_batch(api, change, reason):
    res = api.push("alice", change, ch("listGroups", "ok", "name", "fine"))
    assert statuses(res) == ["rejected", "accepted"]
    assert reasons(res) == [reason, None]
    assert [c["id"] for c in api.pull("alice")["changes"]] == ["ok"]


def test_missing_value_is_rejected(api):
    res = api.push("alice", {"entity": "listGroups", "id": "g", "field": "name", "hlc": H1})
    assert reasons(res) == ["invalid-field"]


def test_too_many_changes_fail_the_request(api):
    r = api.client.post("/api/v1/sync/push", json={"changes": [{}] * 1001})
    assert r.status_code == 422
    assert api.client.post("/api/v1/sync/push", json={"nope": 1}).status_code == 422


def test_oversized_body_fails_the_request(api):
    r = api.client.post("/api/v1/sync/push", content=b" " * (2 * 1024 * 1024 + 1))
    assert r.status_code == 413


def test_task_listid_earlier_in_batch_is_its_scope(api):
    res = api.push(
        "alice",
        ch("lists", "l1", "name", "L"),
        ch("tasks", "t1", "listId", "l1"),
        ch("tasks", "t1", "title", "Milk"),
        ch("tasks", "t2", "title", "no list yet"),
    )
    assert reasons(res) == [None, None, None, "unknown-scope"]


# --- two users -------------------------------------------------------------


@pytest.fixture
def two(api):
    """Alice owns list l1 with task t1, group g1 and a star; Bob owns his own list lb."""
    api.push(
        "alice",
        ch("lists", "l1", "name", "Alice list"),
        ch("tasks", "t1", "listId", "l1"),
        ch("tasks", "t1", "title", "Milk"),
        ch("listGroups", "g1", "name", "Alice group"),
        ch("taskStars", "t1:alice", "starred", True),
    )
    api.push("bob", ch("lists", "lb", "name", "Bob list"))
    return api


def test_other_user_cannot_pull_foreign_rows(two):
    assert [c["id"] for c in own(two.pull("bob"))["changes"]] == ["lb"]
    assert len(own(two.pull("alice"))["changes"]) == 5


def test_other_user_cannot_push_into_foreign_list(two):
    res = two.push("bob", ch("tasks", "t9", "listId", "l1", H2), ch("lists", "l1", "name", "Hijack", H3))
    assert reasons(res) == ["not-a-member", "forbidden"]


def test_other_user_cannot_overwrite_foreign_rows_by_id(two):
    res = two.push(
        "bob",
        ch("listGroups", "g1", "name", "Bob wins", H3),
        ch("tasks", "t1", "title", "Bob wins", H3),
        ch("tasks", "t1", "listId", "lb", H3),  # trying to steal the task
        ch("listGroups", "g1", "newfield", 1, H3),
    )
    assert reasons(res) == ["forbidden"] * 4
    assert {c["value"] for c in two.pull("alice")["changes"] if c["id"] in ("g1", "t1")} == {
        "Alice group", "Milk", "l1",
    }


def test_cannot_write_role_or_foreign_membership_rows(two):
    two.add_member("l1", "bob", "editor")
    res = two.push(
        "bob",
        ch("listMembers", "l1:bob", "role", "owner"),
        ch("listMembers", "l1:alice", "color", "red"),
        ch("listMembers", "l1:bob", "color", "red"),
        ch("listMembers", "lb:bob", "color", "red"),
        ch("listMembers", "l1:carol", "color", "red"),
    )
    assert reasons(res) == ["server-managed", "forbidden", None, None, "forbidden"]


def test_membership_row_needs_membership(two):
    res = two.push("bob", ch("listMembers", "l1:bob", "color", "red"))
    assert reasons(res) == ["not-a-member"]


def test_cannot_star_task_it_cannot_see(two):
    res = two.push(
        "bob",
        ch("taskStars", "t1:bob", "starred", True),
        ch("taskStars", "t1:alice", "starred", False, H3),
        ch("taskStars", "nope:bob", "starred", True),
    )
    assert reasons(res) == ["not-a-member", "forbidden", "unknown-scope"]


def test_stars_and_groups_are_private_per_user(two):
    two.add_member("l1", "bob", "viewer")
    res = two.push("bob", ch("taskStars", "t1:bob", "starred", True))
    assert statuses(res) == ["accepted"]
    alice_ids = {c["id"] for c in two.pull("alice")["changes"]}
    assert "t1:bob" not in alice_ids
    bob = {c["id"] for c in two.pull("bob")["changes"]}
    assert "t1:alice" not in bob and "g1" not in bob and "t1:bob" in bob


def test_user_settings_are_own_and_private(api):
    assert statuses(api.push("alice", ch("userSettings", "alice", "quantityFromTitle", False))) == ["accepted"]
    assert api.pull("alice")["changes"] == [ch("userSettings", "alice", "quantityFromTitle", False)]
    assert api.pull("bob")["changes"] == []


def test_user_settings_id_must_be_the_pushing_user(api):
    res = api.push("alice", ch("userSettings", "bob", "quantityFromTitle", False))
    assert res == [{"status": "rejected", "reason": "forbidden"}]
    assert api.pull("bob")["changes"] == []


def test_editor_may_write_viewer_may_not(two):
    two.add_member("l1", "bob", "editor")
    two.add_member("l1", "carol", "viewer")
    assert statuses(two.push("bob", ch("tasks", "t1", "title", "Oat milk", H2), ch("lists", "l1", "addToTop", False, H2))) == [
        "accepted",
        "accepted",
    ]
    res = two.push("carol", ch("tasks", "t1", "title", "Nope", H3), ch("tasks", "t5", "listId", "l1", H3))
    assert reasons(res) == ["forbidden", "forbidden"]
    assert [c["value"] for c in two.pull("carol")["changes"] if c["field"] == "title"] == ["Oat milk"]


def test_moving_task_resequences_all_its_rows_for_target_members(two):
    two.add_member("l1", "bob", "editor")  # bob may write in l1 and owns lb
    two.push("alice", ch("lists", "l2", "name", "Second"), ch("tasks", "t1", "attrs.note", "2L", H1))
    two.add_member("l2", "carol", "editor")
    before = two.pull("carol")
    assert [c["id"] for c in own(before)["changes"]] == ["l2"]

    # Alice moves t1 from l1 to l2 (she owns both).
    res = two.push("alice", ch("tasks", "t1", "listId", "l2", H2))
    assert statuses(res) == ["accepted"]

    moved = two.pull("carol", since=before["cursor"])
    assert sorted((c["field"], c["value"]) for c in moved["changes"]) == [
        ("attrs.note", "2L"),
        ("listId", "l2"),
        ("title", "Milk"),
    ]
    assert moved["more"] is False
    # Bob (member of l1 only) can no longer write to the task.
    assert reasons(two.push("bob", ch("tasks", "t1", "title", "x", H3))) == ["forbidden"]


def test_move_needs_write_access_in_both_lists(two):
    res = two.push("alice", ch("tasks", "t1", "listId", "lb", H2))  # alice is not a member of bob's list
    assert reasons(res) == ["not-a-member"]
    two.add_member("lb", "alice", "viewer")
    res = two.push("alice", ch("tasks", "t1", "listId", "lb", H2))
    assert reasons(res) == ["forbidden"]
    assert [c["value"] for c in two.pull("bob")["changes"] if c["id"] == "t1"] == []


def test_losing_move_is_ignored_and_leaves_scope_alone(two):
    two.push("alice", ch("lists", "l2", "name", "Second"), ch("tasks", "t1", "listId", "l2", H3))
    res = two.push("alice", ch("tasks", "t1", "listId", "l1", H2))
    assert statuses(res) == ["ignored"]


def test_a_new_list_and_task_in_any_field_order_are_accepted(api):
    # Hooks report a new row's fields in object key order: title may come before listId, the member row before its list.
    results = api.push(
        "alice",
        ch("tasks", "t1", "title", "Milk"),
        ch("listMembers", "L1:alice", "sortKey", "a0"),
        ch("tasks", "t1", "listId", "L1"),
        ch("lists", "L1", "name", "Shopping"),
    )
    assert statuses(results) == ["accepted", "accepted", "accepted", "accepted"]
    assert len(own(api.pull("alice"))["changes"]) == 4


def test_nan_is_rejected_so_it_cannot_break_pull(api):
    r = api.client.post(
        "/api/v1/sync/push",
        content='{"changes": [{"entity": "lists", "id": "L1", "field": "name", "value": NaN, "hlc": "%s"}]}' % H1,
        headers={"content-type": "application/json"},
    )
    assert r.json()["results"] == [{"status": "rejected", "reason": "invalid-value"}]
    assert api.pull("alice")["changes"] == []


def test_deep_nesting_is_rejected_so_it_cannot_break_pull(api):
    deep = "x"
    for _ in range(300):
        deep = [deep]
    results = api.push("alice", ch("lists", "L1", "name", "Shopping"), ch("lists", "L1", "future", deep), ch("lists", "L1", "other", [{"a": [1]}]))
    assert statuses(results) == ["accepted", "rejected", "accepted"]
    assert api.pull("alice")


@pytest.mark.parametrize("field, bad, good", [
    ("attrs.quantity", 10**400, 1.5), ("attrs.quantity", -1e300, None), ("icon", 5, "milk"),
])
def test_task_values_that_would_break_other_members(api, field, bad, good):
    results = api.push("alice", ch("lists", "L1", "name", "S"), ch("tasks", "t1", "listId", "L1"), ch("tasks", "t1", field, bad), ch("tasks", "t1", field, good))
    assert statuses(results) == ["accepted", "accepted", "rejected", "accepted"]


def test_extra_fields_must_be_a_list_of_fields(api):
    good = [{"key": "shop", "kind": "text", "label": {"en": "Shop"}}]
    results = api.push("alice", ch("lists", "L1", "extraFields", "abc"), ch("lists", "L1", "extraFields", [1]), ch("lists", "L1", "extraFields", []), ch("lists", "L1", "extraFields", good, H2))
    assert statuses(results) == ["rejected", "rejected", "accepted", "accepted"]
