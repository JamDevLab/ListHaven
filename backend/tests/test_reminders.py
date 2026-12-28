"""Reminders: user scope in sync, scheduler, ntfy request shape, action tokens, ntfy URL validation."""

import json
import sqlite3
import urllib.error

import pytest

from listhaven.reminders.store import MAX_TRIES, create_action_token, send_due_reminders
from test_api import H1, H2, NOW, Api, api, ch, reasons, statuses  # noqa: F401

PUBLIC = "https://lists.example.org"
HOUR = 3600 * 1000
NTFY = "https://ntfy.example.org/my-topic"


class Fake:
    def __init__(self):
        self.calls = []

    def __call__(self, url, headers, body):
        self.calls.append((url, headers, body))


def setup(api, remind_at=NOW - 1000, ntfy=NTFY, user="alice", rid=None):
    """Alice owns list l1 with task t1 ("Milk"); her reminder is due."""
    api.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "Milk"))
    if user != "alice":
        api.add_member("l1", user, "editor")
    rid = rid or f"t1:{user}"
    api.push(user, ch("reminders", rid, "remindAt", remind_at))
    if ntfy:
        api.push(user, ch("userSettings", user, "ntfyUrl", ntfy))
    return rid


def db_of(api):
    db = sqlite3.connect(api.db_path, isolation_level=None)
    db.row_factory = sqlite3.Row
    return db


def run(api, send, now=NOW, public=PUBLIC):
    db = db_of(api)
    try:
        return send_due_reminders(db, now, send, public)
    finally:
        db.close()


def test_reminders_are_user_scoped(api):
    setup(api)
    assert reasons(api.push("bob", ch("reminders", "t1:alice", "remindAt", 5, H2))) == ["forbidden"]
    api.add_member("l1", "bob", "viewer")
    assert statuses(api.push("bob", ch("reminders", "t1:bob", "remindAt", 5))) == ["accepted"]
    assert not [c for c in api.pull("alice")["changes"] if c["id"] == "t1:bob"]
    assert [c["id"] for c in api.pull("bob")["changes"] if c["entity"] == "reminders"] == ["t1:bob"]
    carol = api.push("carol", ch("reminders", "t1:carol", "remindAt", 5))
    assert reasons(carol) == ["not-a-member"]
    assert reasons(api.push("alice", ch("reminders", "t1:alice", "remindAt", "soon", H2))) == ["invalid-value"]


def test_task_recurrence_fields_sync(api):
    setup(api)
    res = api.push("alice", ch("tasks", "t1", "rrule", "FREQ=DAILY"), ch("tasks", "t1", "lastDoneAt", "x"), ch("tasks", "t1", "lastDoneBy", "alice"))
    assert statuses(res) == ["accepted"] * 3


@pytest.mark.parametrize("url,ok", [(NTFY, True), (None, True), ("http://ntfy.sh/x", False), ("ftp://x/y", False), ("https://", False), (5, False), ("https://a b/c", False)])
def test_ntfy_url_validation(api, url, ok):
    res = api.push("alice", ch("userSettings", "alice", "ntfyUrl", url))
    assert (statuses(res) == ["accepted"]) == ok


def test_due_reminder_fires_once_with_ntfy_shape(api):
    setup(api)
    send = Fake()
    assert run(api, send) == 1
    (url, headers, body), = send.calls
    assert url == NTFY and body == b"Home" and headers["Title"] == "Milk"
    assert headers["Click"] == f"{PUBLIC}/#/list/l1/task/t1"
    done, later = headers["Actions"].split("; ")
    assert done.startswith(f"http, Done, {PUBLIC}/api/v1/reminders/action/") and done.endswith("?do=done, method=POST, clear=true")
    assert later.startswith("http, Later, ") and "?do=later" in later
    run(api, send)
    assert len(send.calls) == 1
    # a new remindAt fires again
    api.push("alice", ch("reminders", "t1:alice", "remindAt", NOW - 500, H2))
    run(api, send)
    assert len(send.calls) == 2


def test_without_public_url_no_click_or_actions_and_non_ascii_title(api):
    setup(api)
    api.push("alice", ch("tasks", "t1", "title", "Käse 🧀", H2))
    send = Fake()
    run(api, send, public=None)
    headers = send.calls[0][1]
    assert set(headers) == {"Title"} and headers["Title"].startswith("=?UTF-8?B?")


def test_recurring_task_offers_only_later(api):
    setup(api)
    api.push("alice", ch("tasks", "t1", "rrule", "FREQ=DAILY"))
    send = Fake()
    run(api, send)
    actions = send.calls[0][1]["Actions"]
    assert "Done" not in actions and "Later" in actions


def test_future_reminder_waits(api):
    setup(api, remind_at=NOW + 1000)
    send = Fake()
    assert run(api, send) == 0
    run(api, send, now=NOW + 2000)
    assert len(send.calls) == 1


@pytest.mark.parametrize("change", [
    ("tasks", "t1", "done", True),
    ("tasks", "t1", "deleted", True),
    ("reminders", "t1:alice", "deleted", True),
])
def test_skipped_reminders(api, change):
    setup(api)
    api.push("alice", ch(*change, H2))
    send = Fake()
    run(api, send)
    assert send.calls == []


def test_other_users_ntfy_and_missing_setting(api):
    setup(api, ntfy=None)
    send = Fake()
    run(api, send)
    assert send.calls == []  # no ntfy address: nothing to send, and it is marked sent
    api.push("alice", ch("userSettings", "alice", "ntfyUrl", NTFY))
    run(api, send)
    assert send.calls == []


def test_a_time_already_past_when_set_waits_for_the_next_day(api):
    setup(api, remind_at=NOW - 23 * HOUR)
    send = Fake()
    run(api, send)
    assert send.calls == []
    run(api, send, now=NOW + HOUR)
    assert len(send.calls) == 1


def test_comes_again_each_day_until_the_task_is_done(api):
    setup(api)
    send = Fake()
    for hours in (0, 1, 23.9, 24, 24.5, 48):
        run(api, send, now=NOW + int(hours * HOUR))
    assert len(send.calls) == 3
    db = db_of(api)
    assert db.execute("SELECT COUNT(*) FROM reminders_sent").fetchone()[0] == 1  # one row per reminder
    api.push("alice", ch("tasks", "t1", "done", True))
    run(api, send, now=NOW + 72 * HOUR)
    assert len(send.calls) == 3


def test_a_missed_repeat_waits_for_the_next_day_but_a_missed_reminder_comes_late(api):
    setup(api)
    send = Fake()
    run(api, send, now=NOW + 5 * HOUR)  # the server was down
    assert len(send.calls) == 1
    run(api, send, now=NOW + 30 * HOUR)
    assert len(send.calls) == 1


def test_user_who_lost_access_gets_nothing(api):
    setup(api, user="bob")
    db = db_of(api)
    db.execute("DELETE FROM memberships WHERE user_id='bob'")
    send = Fake()
    run(api, send)
    assert send.calls == []


def failing(error, calls):
    def send(*args):
        calls.append(args)
        raise error

    return send


def test_network_trouble_is_retried_until_it_arrives_once(api):
    setup(api)
    run(api, failing(urllib.error.URLError("down"), []))
    send = Fake()
    run(api, send, now=NOW + 60_000)
    run(api, send, now=NOW + 120_000)
    assert len(send.calls) == 1


def test_retries_end(api):
    setup(api)
    calls = []
    for minute in range(MAX_TRIES + 5):
        run(api, failing(urllib.error.URLError("down"), calls), now=NOW + minute * 60_000)
    assert len(calls) == MAX_TRIES


def test_no_retry_for_a_refusal_or_a_task_done_meanwhile(api):
    setup(api)
    calls = []
    refused = failing(urllib.error.HTTPError(NTFY, 403, "forbidden", {}, None), calls)
    run(api, refused)
    run(api, refused)
    assert len(calls) == 1
    api.push("alice", ch("reminders", "t1:alice", "remindAt", NOW - 500, H2))
    run(api, failing(urllib.error.URLError("down"), []))
    api.push("alice", ch("tasks", "t1", "done", True))
    send = Fake()
    run(api, send)
    assert send.calls == []


def test_only_the_failed_channel_is_repeated(api):
    setup(api)
    api.client.post("/api/v1/push/subscribe", json={"endpoint": "https://push.example/a", "keys": {"p256dh": "a", "auth": "b"}})
    ntfy, pushed, db = Fake(), [], db_of(api)
    send_due_reminders(db, NOW, ntfy, PUBLIC, failing(ConnectionError("down"), []))
    send_due_reminders(db, NOW, ntfy, PUBLIC, lambda sub, payload: pushed.append(sub["endpoint"]))
    db.close()
    assert (len(ntfy.calls), pushed) == (1, ["https://push.example/a"])


def token_for(api, rid="t1:alice", user="alice", now=NOW):
    db = db_of(api)
    return create_action_token(db, rid, user, now)


def action(api, token, do, now_shift=0):
    api.app.state.now = lambda: NOW + now_shift
    return api.client.post(f"/api/v1/reminders/action/{token}", params={"do": do})


def test_later_moves_remind_at_and_is_pullable(api):
    setup(api)
    cursor = api.pull("alice")["cursor"]
    r = action(api, token_for(api), "later")
    assert r.status_code == 204
    pulled = api.pull("alice", since=cursor)["changes"]
    assert [(c["entity"], c["id"], c["field"], c["value"]) for c in pulled] == [("reminders", "t1:alice", "remindAt", NOW + HOUR)]
    # the same link keeps working (done too) until it expires
    assert action(api, token_for(api), "later").status_code == 204


def test_done_ticks_the_task_and_is_pullable(api):
    setup(api)
    cursor = api.pull("alice")["cursor"]
    assert action(api, token_for(api), "done").status_code == 204
    got = {c["field"]: c["value"] for c in api.pull("alice", since=cursor)["changes"]}
    assert got["done"] is True and got["doneBy"] == "alice" and got["doneAt"].endswith("Z")


def test_done_refused_for_recurring(api):
    setup(api)
    api.push("alice", ch("tasks", "t1", "rrule", "FREQ=DAILY"))
    assert action(api, token_for(api), "done").status_code == 409
    assert action(api, token_for(api), "later").status_code == 204


def test_unknown_expired_and_wrong_do(api):
    setup(api)
    assert action(api, "nope", "later").status_code == 404
    token = token_for(api)
    assert action(api, token, "later", now_shift=7 * 24 * HOUR + 1).status_code == 404
    assert action(api, token, "bogus").status_code == 422


def test_token_is_bound_to_its_reminder_and_user(api):
    setup(api)
    api.push("alice", ch("reminders", "t1:alice", "deleted", False, H2))
    api.add_member("l1", "bob", "editor")
    token = token_for(api, "t1:bob", "bob")
    action(api, token, "later")
    changes = api.pull("alice")["changes"]
    assert not any(c["id"] == "t1:bob" for c in changes)  # bob's token touches only bob's reminder
    db = db_of(api)
    db.execute("DELETE FROM memberships WHERE user_id='bob'")
    assert action(api, token, "later").status_code == 404


def test_ntfy_test_endpoint(api):
    setup(api)
    api.user = "alice"
    send = Fake()
    api.app.state.send = send
    assert api.client.post("/api/v1/me/ntfy-test").status_code == 200
    assert send.calls[0][0] == NTFY and send.calls[0][1]["Title"] == "ListHaven"

    def http_error(*a):
        raise urllib.error.HTTPError(NTFY, 403, "no", {}, None)

    api.app.state.send = http_error
    r = api.client.post("/api/v1/me/ntfy-test")
    assert r.status_code == 502 and "403" in r.json()["detail"]
    api.user = "bob"
    assert api.client.post("/api/v1/me/ntfy-test").status_code == 502  # no address saved


@pytest.mark.parametrize("body,header", [
    ({"token": " tk_abc "}, "Bearer tk_abc"),
    ({"user": "phil", "password": "pä:ss"}, "Basic cGhpbDpww6Q6c3M="),
])
def test_ntfy_sign_in_goes_only_to_its_server(api, body, header):
    url = "/api/v1/me/ntfy-auth"
    api.user = "alice"
    assert api.client.post(url, json=body).status_code == 409  # no address yet
    setup(api)
    assert api.client.get(url).json() == {"set": False}
    assert api.client.post(url, json=body).status_code == 204
    assert api.client.get(url).json() == {"set": True}
    send = Fake()
    run(api, send)
    api.app.state.send = send
    api.client.post("/api/v1/me/ntfy-test")
    assert [c[1]["Authorization"] for c in send.calls] == [header, header]

    # Another server never sees it, neither does a topic of someone else on the same one.
    api.push("alice", ch("userSettings", "alice", "ntfyUrl", "https://evil.example.org/my-topic", H2))
    api.client.post("/api/v1/me/ntfy-test")
    api.push("bob", ch("userSettings", "bob", "ntfyUrl", NTFY))
    api.user = "bob"
    api.client.post("/api/v1/me/ntfy-test")
    assert not any("Authorization" in c[1] for c in send.calls[2:]) and len(send.calls) == 4

    api.user = "alice"
    assert api.client.delete(url).status_code == 204
    assert db_of(api).execute("SELECT COUNT(*) FROM ntfy_auth").fetchone()[0] == 0


@pytest.mark.parametrize("body", [{}, {"token": ""}, {"token": "a\nX-Evil: 1"}, {"user": "a:b", "password": "x"}, {"user": "a", "password": ""}])
def test_ntfy_sign_in_is_validated(api, body):
    setup(api)
    api.user = "alice"
    assert api.client.post("/api/v1/me/ntfy-auth", json=body).status_code == 422


def test_reminder_goes_to_the_webhook_as_json(api):
    hook = "https://gotify.example.org/message?token=abc"
    setup(api, ntfy=None)
    assert statuses(api.push("alice", ch("userSettings", "alice", "reminderWebhookUrl", hook))) == ["accepted"]
    send = Fake()
    assert run(api, send) == 1
    (url, headers, body), = send.calls
    sent = json.loads(body)
    assert url == hook and headers == {"Content-Type": "application/json"}
    assert (sent["title"], sent["message"], sent["taskId"], sent["url"]) == ("Milk", "Home", "t1", f"{PUBLIC}/#/list/l1/task/t1")
    assert sent["doneUrl"].startswith(f"{PUBLIC}/api/v1/reminders/action/") and sent["laterUrl"].endswith("?do=later")
    assert run(api, send) == 0


def test_only_the_missed_target_is_tried_again(api):
    setup(api)
    api.push("alice", ch("userSettings", "alice", "reminderWebhookUrl", "https://hook.example.org/x"))
    calls = []

    def send(url, headers, body):
        calls.append(url)
        if "hook" in url and calls.count(url) == 1:
            raise OSError("down")

    run(api, send)
    run(api, send)
    assert sorted(calls) == ["https://hook.example.org/x"] * 2 + [NTFY]


def test_webhook_test_message(api):
    assert api.client.post("/api/v1/me/webhook-test").status_code == 502


@pytest.mark.parametrize("bad", [-(10**30), -1, 2**53, True])
def test_one_impossible_time_does_not_stop_the_reminders_of_others(api, bad):
    setup(api)
    assert api.push("alice", ch("reminders", "t1:alice", "remindAt", bad, H2))[0]["status"] == "rejected"
    # Stored by a version that did not check yet, and read first.
    db_of(api).execute(
        "INSERT INTO fields (entity, entity_id, field, value, hlc, seq, scope_user_id) VALUES ('reminders', 'a0:alice', 'remindAt', ?, ?, 0, 'alice')",
        (json.dumps(-(10**30)), H1))
    send = Fake()
    assert run(api, send) == 1
    assert len(send.calls) == 1
