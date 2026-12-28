"""Bad values, big bodies, redirects, and exact add-on dispatch."""

import http.server
import json
import threading
import time
import urllib.error
from concurrent.futures import ThreadPoolExecutor

import pytest
from fastapi.testclient import TestClient

from listhaven.addons import changes_at
from listhaven.outgoing import send_http
from test_accounts import API, PASSWORD, Server
from test_api import Api, H2, api, ch, reasons, statuses  # noqa: F401  (api is a fixture)
from test_caldav import basic, env  # noqa: F401

BAD = [("title", 5), ("title", None), ("title", "\ud83d"), ("position", ""), ("position", "!"), ("position", "A"), ("position", "a"), ("position", "a00"), ("position", "A" + "0" * 26), ("createdAt", "garbage"), ("doneAt", 7),
       ("dueDate", "2026-13-01"), ("dueTime", "9"), ("rrule", "FREQ=DAILY\nX:1"), ("parentId", 1), ("attrs.davName", {})]


@pytest.mark.parametrize("field,value", BAD)
def test_values_that_would_break_readers_are_rejected(api, field, value):  # noqa: F811
    api.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "t1", "listId", "l1"))
    body = json.dumps({"changes": [ch("tasks", "t1", field, value, H2)]})  # escapes the half surrogate pair like a browser
    r = api.client.post("/api/v1/sync/push", content=body, headers={"content-type": "application/json"})
    assert reasons(r.json()["results"]) == ["invalid-value"]


@pytest.mark.parametrize("field,value", [("name", 5), ("name", None), ("category", {}), ("unit", 3), ("uses", "x"), ("quantity", "1")])
def test_suggestions_that_would_break_other_apps_are_rejected(api, field, value):  # noqa: F811
    api.push("alice", ch("lists", "l1", "name", "Home"))
    assert reasons(api.push("alice", ch("suggestions", "l1:a", field, value))) == ["invalid-value"]


def test_guesses_sent_at_once_are_all_counted(tmp_path):
    srv = Server(tmp_path)
    srv.setup_admin()
    bad = {"handle": "admin", "password": "wrong password"}
    with ThreadPoolExecutor(20) as pool:
        codes = list(pool.map(lambda _: srv.client().post(f"{API}/auth/login", json=bad).status_code, range(20)))
    assert sorted(codes) == [401] * 5 + [429] * 15


def test_right_passwords_and_bad_forms_are_not_counted(tmp_path):
    srv = Server(tmp_path)
    srv.setup_admin()
    for _ in range(6):
        assert srv.client().post(f"{API}/auth/login", json={"handle": "admin", "password": PASSWORD}).status_code == 200
        assert srv.client().post(f"{API}/auth/login", json={}).status_code == 422


def test_a_repeated_property_or_address_is_answered_once(env):  # noqa: F811
    ns = 'xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"'
    href = f"<D:href>{env.dav.cal('l2')}t2.ics</D:href>"
    body = f"<C:calendar-multiget {ns}><D:prop>{'<C:calendar-data/>' * 50}</D:prop>{href * 50}</C:calendar-multiget>"
    assert env.dav("REPORT", env.dav.cal("l2"), body).text.count("BEGIN:VTODO") == 1


@pytest.mark.parametrize("line", ["SUMMARY:" + "9" * 400 + " 1/2 x", "SUMMARY:" + "9" * 400 + " x"])
def test_a_number_too_large_for_an_amount_stays_in_the_title(env, line):  # noqa: F811
    text = f"BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:big\r\n{line}\r\nEND:VTODO\r\nEND:VCALENDAR\r\n"
    assert env.dav("PUT", env.dav.cal() + "big.ics", text).status_code == 201


def test_a_due_time_outside_the_calendar_is_refused(env, monkeypatch):  # noqa: F811
    codes = []
    for zone in ("Asia/Tokyo", "America/New_York"):
        monkeypatch.setenv("TZ", zone)
        time.tzset()
        for due in ("00010101T000000Z", "99991231T235959Z"):
            text = f"BEGIN:VCALENDAR\r\nBEGIN:VTODO\r\nUID:u\r\nDUE:{due}\r\nEND:VTODO\r\nEND:VCALENDAR\r\n"
            codes.append(env.dav("PUT", env.dav.cal() + f"{zone[:2]}{due[:4]}.ics", text).status_code)
    monkeypatch.undo()
    time.tzset()
    assert codes == [201, 403, 403, 201]


def test_a_bad_first_change_creates_no_list(api):  # noqa: F811
    assert reasons(api.push("alice", ch("lists", "l1", "name", 5))) == ["invalid-value"]
    assert api.pull("alice")["changes"] == []


def test_unknown_fields_stay_free_form(api):  # noqa: F811
    res = api.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "attrs.rating", {"stars": 5}))
    assert statuses(res) == ["accepted"] * 3


def test_create_works_next_to_a_task_without_position(api):  # noqa: F811
    api.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "x"))
    assert api.client.post("/api/v1/lists/l1/tasks", json={"title": "new"}).status_code == 201


def test_control_characters_do_not_break_caldav(env):  # noqa: F811
    env.web.post(f"{API}/sync/push", json={"changes": [ch("tasks", "t2", "title", "a\x0bb", H2)]})
    query = '<C:calendar-query xmlns:D="DAV:" xmlns:C="urn:ietf:params:xml:ns:caldav"><D:prop><C:calendar-data/></D:prop></C:calendar-query>'
    from xml.etree import ElementTree

    assert "SUMMARY:ab" in ElementTree.tostring(ElementTree.fromstring(env.dav("REPORT", env.dav.cal("l2"), query, Depth="1").content), "unicode")


def test_rest_and_caldav_delete_take_the_subtasks_along(env):  # noqa: F811
    for parent, delete in (("p1", lambda: env.web.delete(f"{API}/tasks/p1")), ("p2", lambda: env.dav("DELETE", env.dav.cal("l2") + "p2.ics"))):
        env.web.post(f"{API}/sync/push", json={"changes": [
            ch("tasks", parent, "listId", "l2"), ch("tasks", parent, "title", "P"),
            ch("tasks", f"{parent}s", "listId", "l2"), ch("tasks", f"{parent}s", "title", "S"), ch("tasks", f"{parent}s", "parentId", parent)]})
        assert delete().status_code == 204
        assert {t["id"] for t in env.web.get(f"{API}/lists/l2/tasks").json()} == {"t2"}


def test_rest_does_not_finish_a_recurring_task(env):  # noqa: F811
    env.web.post(f"{API}/sync/push", json={"changes": [ch("tasks", "t1", "rrule", "FREQ=WEEKLY", H2)]})
    assert env.web.patch(f"{API}/tasks/t1", json={"done": True}).status_code == 409
    assert env.web.patch(f"{API}/tasks/t1", json={"title": "Flour"}).json()["done"] is False


def test_body_limit_counts_chunked_uploads_before_sign_in(tmp_path):
    client = Server(tmp_path).client()

    def chunks():
        for _ in range(3):
            yield b"x" * 1024 * 1024

    assert client.request("PROPFIND", "/dav/", content=chunks()).status_code == 413
    assert client.post(f"{API}/auth/login", content=chunks()).status_code == 413


def test_wrong_caldav_tokens_lock_out_neither_sign_in_nor_valid_tokens(env):  # noqa: F811
    codes = [env.web.request("PROPFIND", "/dav/", headers=basic("admin", "revoked")).status_code for _ in range(6)]
    assert codes == [401] * 5 + [429]
    assert env.dav("PROPFIND", "/dav/").status_code == 207
    assert env.client().post(f"{API}/auth/login", json={"handle": "admin", "password": PASSWORD}).status_code == 200


def test_api_token_cannot_invite_accounts(env):  # noqa: F811
    r = env.client().post(f"{API}/admin/invites", headers={"Authorization": f"Bearer {env.dav.token}"})
    assert r.status_code == 403


def test_send_http_does_not_follow_redirects():
    hits = []

    class Handler(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            hits.append(self.path)
            self.send_response(302)
            self.send_header("Location", "/internal")
            self.end_headers()

        do_GET = do_POST

        def log_message(self, *args):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with pytest.raises(urllib.error.HTTPError):
            send_http(f"http://127.0.0.1:{server.server_port}/topic", {}, b"x")
    finally:
        server.shutdown()
    assert hits == ["/topic"]


def test_addons_get_only_the_changes_of_the_request_itself(api, monkeypatch):  # noqa: F811
    """Two overlapping pushes: Bob commits while Alice's request is still between commit and dispatch."""
    seen = []
    addons = api.app.state.addons
    monkeypatch.setattr(addons, "dispatch", lambda db, seqs, writer: seen.append((writer, [c["id"] for c in changes_at(db, seqs, writer)])))
    hub_connected = api.app.state.hub.connected
    raced = []

    def connected():
        if not raced:
            raced.append(1)
            TestClient(api.app)
            api.push("bob", ch("lists", "l2", "name", "Bob"))
        return hub_connected()

    monkeypatch.setattr(api.app.state.hub, "connected", connected)
    api.push("alice", ch("lists", "l1", "name", "Alice"))
    assert [(w, set(ids)) for w, ids in seen] == [("bob", {"l2", "l2:bob"}), ("alice", {"l1", "l1:alice"})]
