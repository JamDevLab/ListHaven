"""The server's own backups, and removing for good what was deleted long ago."""

import sqlite3

import pytest

from listhaven import maintenance, restore
from listhaven.db import connect, migrate
from listhaven.photos import remove_unused
from listhaven.sync.hlc import server_tick
from listhaven.sync.purge import purge
from test_accounts import API, DAY, HOUR, PASSWORD, START, Server
from test_api import ch
from test_sharing import L, account, link, push, shared


@pytest.fixture
def srv(tmp_path):
    return Server(tmp_path)


def names(tmp_path):
    return sorted(f.name for f in (tmp_path / "backups").iterdir())


def test_backups_once_a_day_and_only_the_newest_stay(srv, tmp_path, monkeypatch):
    monkeypatch.setenv("LISTHAVEN_BACKUP_KEEP", "2")
    srv.setup_admin()
    for hours in (0, 1, 23, 24):
        srv.clock[0] += hours * HOUR
        maintenance.run(srv.app)
    assert names(tmp_path) == ["listhaven-20231115-221320.db", "listhaven-20231116-221320.db"]

    stored = srv.web.get(f"{API}/admin/overview").json()["backups"]
    assert [b["createdAt"] for b in stored] == [START + 2 * DAY, START + DAY] and stored[0]["bytes"] > 0
    get = lambda name, password=PASSWORD: srv.web.post(f"{API}/admin/backup", json={"password": password, "name": name})
    assert get(stored[0]["name"], "wrong one").status_code == 403
    assert get("../test.db").status_code == 404
    assert get(stored[0]["name"]).content == (tmp_path / "backups" / stored[0]["name"]).read_bytes()

    monkeypatch.setenv("LISTHAVEN_DB", str(tmp_path / "new.db"))
    assert restore.main([str(tmp_path / "backups" / stored[0]["name"])]) == 0


def test_backups_can_be_off_but_are_never_wiped_by_that(srv, tmp_path, monkeypatch):
    srv.setup_admin()
    assert srv.web.post(f"{API}/admin/backups").status_code == 204
    monkeypatch.setenv("LISTHAVEN_BACKUP_KEEP", "0")
    srv.clock[0] += 9 * DAY
    maintenance.run(srv.app)
    assert len(names(tmp_path)) == 1
    assert srv.web.post(f"{API}/admin/backups").status_code == 204
    assert len(names(tmp_path)) == 2


def test_a_failed_backup_shows_and_stops_the_removal(srv, tmp_path, monkeypatch):
    shared(srv)
    push(srv.web, ch("tasks", "T", "deleted", True))
    (tmp_path / "file").write_text("")
    monkeypatch.setenv("LISTHAVEN_BACKUP_DIR", str(tmp_path / "file"))
    srv.clock[0] += 91 * DAY
    maintenance.run(srv.app)
    db = sqlite3.connect(srv.db_path)
    assert db.execute("SELECT 1 FROM fields WHERE entity_id = 'T'").fetchone()
    db.close()
    assert srv.web.post(f"{API}/auth/login", json={"handle": "admin", "password": PASSWORD}).status_code == 200
    assert srv.web.get(f"{API}/admin/overview").json()["backupFailed"] is True
    assert srv.web.post(f"{API}/admin/backups").status_code == 409


def test_long_deleted_tasks_and_lists_go_everywhere(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv)['token']}/accept")
    at = lambda days: server_tick(None, START + days * DAY)
    push(srv.web, ch("tasks", "T", "deleted", True, at(0)), ch("tasks", "new", "listId", L), ch("tasks", "new", "title", "x"),
         ch("lists", "gone", "name", "Old"), ch("tasks", "G", "listId", "gone"), ch("tasks", "G", "title", "in a deleted list"))
    push(srv.web, ch("lists", "gone", "deleted", True, at(0)))
    push(bob, ch("reminders", f"T:{bob_id}", "remindAt", START + DAY))
    srv.clock[0] += 50 * DAY
    push(srv.web, ch("tasks", "new", "deleted", True, at(50)))
    cursor = bob.get(f"{API}/sync/pull").json()["cursor"]
    admin_cursor = srv.web.get(f"{API}/sync/pull").json()["cursor"]

    srv.clock[0] += 39 * DAY
    maintenance.run(srv.app)
    assert bob.get(f"{API}/sync/pull", params={"since": cursor}).json()["changes"] == []

    srv.clock[0] += 2 * DAY
    maintenance.run(srv.app)
    # Bob's device learns that the task left for a list it does not have, which makes it drop the task.
    seen = bob.get(f"{API}/sync/pull", params={"since": cursor}).json()["changes"]
    assert [(c["entity"], c["id"], c["field"], c["value"]) for c in seen] == [("tasks", "T", "listId", "-")]
    seen = srv.web.get(f"{API}/sync/pull", params={"since": admin_cursor}).json()["changes"]
    assert ("listMembers", "role", None) in [(c["entity"], c["field"], c["value"]) for c in seen if c["id"].startswith("gone:")]
    db = sqlite3.connect(srv.db_path)
    left = {r[0] for r in db.execute("SELECT entity_id FROM fields WHERE entity IN ('tasks', 'reminders', 'lists')")}
    db.close()
    assert left == {"new", L}
    # A late change from a device that was away brings neither back.
    late = push(srv.web, ch("tasks", "T", "title", "back", at(91)), ch("lists", "gone", "name", "back", at(91)))
    assert [r["status"] for r in late] == ["rejected", "rejected"]


def test_the_clean_up_reads_only_the_rows_it_needs(tmp_path):
    db = connect(str(tmp_path / "test.db"))
    migrate(db)
    ran = []
    db.set_trace_callback(ran.append)
    purge(db, START)
    remove_unused(db, str(tmp_path / "test.db"), START)
    db.set_trace_callback(None)
    for part, index in (("field = 'deleted'", "fields_deleted"), ("field = 'attrs.photo'", "fields_photo")):
        found = [sql for sql in ran if part in sql]
        assert found
        for sql in found:
            assert index in " ".join(row["detail"] for row in db.execute(f"EXPLAIN QUERY PLAN {sql}")), sql
