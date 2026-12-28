"""Web Push: VAPID key, subscription endpoints, delivery to the right user, dead subscriptions."""

import json
from types import SimpleNamespace

from fastapi.testclient import TestClient

from listhaven.app import create_app
from listhaven.reminders.push import get_vapid
from test_api import api, NOW  # noqa: F401
from test_reminders import PUBLIC, db_of, setup

SUB = {"endpoint": "https://push.example.org/abc", "keys": {"p256dh": "pk", "auth": "au"}}


class FakePush:
    def __init__(self, fail=None):
        self.calls, self.fail = [], fail

    def __call__(self, sub, payload):
        self.calls.append((sub, json.loads(payload)))
        if self.fail:
            raise self.fail


def subscribe(api, user="alice", sub=SUB):
    api.user = user
    return api.client.post("/api/v1/push/subscribe", json=sub)


def run(api, push, now=NOW):
    from listhaven.reminders.store import send_due_reminders

    db = db_of(api)
    try:
        return send_due_reminders(db, now, lambda *a: None, PUBLIC, push)
    finally:
        db.close()


def count(api):
    db = db_of(api)
    try:
        return db.execute("SELECT COUNT(*) FROM push_subs").fetchone()[0]
    finally:
        db.close()


def test_key_is_created_once_and_survives_restart(api):
    k1 = api.client.get("/api/v1/push/key").json()["key"]
    assert len(k1) == 87  # 65-byte uncompressed point, base64url without padding
    assert api.client.get("/api/v1/push/key").json()["key"] == k1
    again = TestClient(create_app(api.db_path, now=lambda: NOW))
    assert again.get("/api/v1/push/key").json()["key"] == k1


def test_subscribe_upserts_and_unsubscribe_is_own_only(api):
    assert subscribe(api).status_code == 204
    assert subscribe(api).status_code == 204
    assert count(api) == 1
    api.user = "bob"
    api.client.post("/api/v1/push/unsubscribe", json={"endpoint": SUB["endpoint"]})
    assert count(api) == 1  # not bob's
    assert subscribe(api, "bob").status_code == 204  # same browser, new user: takes over
    api.user = "alice"
    api.client.post("/api/v1/push/unsubscribe", json={"endpoint": SUB["endpoint"]})
    assert count(api) == 1
    api.user = "bob"
    assert api.client.post("/api/v1/push/unsubscribe", json={"endpoint": SUB["endpoint"]}).status_code == 204
    assert count(api) == 0


def test_subscribe_validates_endpoint(api):
    for endpoint in ("http://push.example.org/x", "https://p.example.org/" + "x" * 3000, "ftp://x"):
        assert subscribe(api, sub={**SUB, "endpoint": endpoint}).status_code == 422
    assert subscribe(api, sub={"endpoint": SUB["endpoint"], "keys": {}}).status_code == 422
    assert count(api) == 0


def test_scheduler_pushes_only_to_the_reminders_user(api):
    setup(api, ntfy=None)
    subscribe(api, "alice")
    subscribe(api, "bob", {**SUB, "endpoint": "https://push.example.org/bob"})
    push = FakePush()
    assert run(api, push) == 1
    [(sub, payload)] = push.calls
    assert sub["endpoint"] == SUB["endpoint"]
    assert payload["title"] == "Milk" and payload["taskId"] == "t1" and payload["listId"] == "l1"
    assert [a["action"] for a in payload["actions"]] == ["done", "later"]
    assert payload["actions"][0]["url"].startswith(PUBLIC + "/api/v1/reminders/action/")
    assert run(api, push) == 0 and len(push.calls) == 1  # once


def test_recurring_task_has_only_later(api):
    from test_api import ch

    setup(api, ntfy=None)
    api.push("alice", ch("tasks", "t1", "rrule", "FREQ=DAILY"))
    subscribe(api)
    push = FakePush()
    run(api, push)
    assert [a["action"] for a in push.calls[0][1]["actions"]] == ["later"]


def test_gone_subscription_is_removed_other_errors_kept(api):
    setup(api, ntfy=None)
    subscribe(api)
    subscribe(api, sub={**SUB, "endpoint": "https://push.example.org/other"})

    class Boom(Exception):
        response = SimpleNamespace(status_code=410)

    def send(sub, payload):
        if sub["endpoint"].endswith("abc"):
            raise Boom()
        raise RuntimeError("down")

    assert run(api, send) == 1  # the loop survives
    assert count(api) == 1


def test_push_works_without_public_url(api):
    from listhaven.reminders.store import send_due_reminders

    setup(api, ntfy=None)
    subscribe(api)
    push, db = FakePush(), db_of(api)
    send_due_reminders(db, NOW, lambda *a: None, None, push)
    assert push.calls[0][1]["actions"][1]["url"].startswith("/api/v1/reminders/action/")


def test_vapid_pair_loads_for_sending(api):
    from listhaven.reminders.push import make_sender

    make_sender(get_vapid(db_of(api))[0])  # the stored PEM parses


def test_a_push_waits_for_a_sleeping_device(monkeypatch):
    import base64

    import requests
    from cryptography.hazmat.primitives import serialization
    from cryptography.hazmat.primitives.asymmetric import ec
    from py_vapid import Vapid

    from listhaven.reminders.push import make_sender

    sent = {}

    def post(self, url, **kwargs):
        sent.update(kwargs["headers"])
        answer = requests.Response()
        answer.status_code = 201
        return answer

    monkeypatch.setattr(requests.Session, "post", post)
    device = ec.generate_private_key(ec.SECP256R1()).public_key().public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
    vapid = Vapid()
    vapid.generate_keys()
    keys = {"p256dh": base64.urlsafe_b64encode(device).decode(), "auth": base64.urlsafe_b64encode(b"0" * 16).decode()}
    make_sender(vapid.private_pem().decode())({"endpoint": "https://push.example.com/1", "keys": keys}, "{}")
    headers = {k.lower(): v for k, v in sent.items()}
    assert (int(headers["ttl"]), headers["urgency"]) == (86400, "high")  # with 0 the push service drops it at once
