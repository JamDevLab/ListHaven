"""Add-ons: loader (fake entry points), change hook, write path, and the example webhook add-on."""

import json
import sys
from pathlib import Path

import pytest

import listhaven.addons as addons_module
from listhaven.db import connect
from listhaven.app import create_app
from test_accounts import API, Server
from test_api import Api, api, ch, statuses  # noqa: F401
from test_app_client import bearer

sys.path.insert(0, str(Path(__file__).parents[2] / "addons" / "listhaven-webhook" / "src"))
import listhaven_webhook  # noqa: E402


class FakeEntryPoint:
    def __init__(self, name, setup):
        self.name, self._setup = name, setup
        self.dist = None

    def load(self):
        if isinstance(self._setup, Exception):
            raise self._setup
        return self._setup


@pytest.fixture
def plug(monkeypatch):
    """Replaces the installed entry points; returns the list to fill before create_app."""
    eps: list = []
    monkeypatch.setattr(addons_module, "entry_points", lambda group: eps)
    return eps


def make_api(tmp_path):
    return Api(tmp_path)


def test_loader_skips_failing_addons_and_lists_the_rest(tmp_path, plug, caplog):
    caplog.set_level("INFO")
    def broken(ctx):
        raise RuntimeError("boom")

    plug += [FakeEntryPoint("good", lambda ctx: None), FakeEntryPoint("bad-setup", broken),
             FakeEntryPoint("bad-import", ImportError("nope"))]
    a = make_api(tmp_path)
    assert [x["name"] for x in a.client.get(f"{API}/addons").json()] == ["good"]
    assert "bad-setup" in caplog.text and "bad-import" in caplog.text and "good" in caplog.text


def test_addons_list_needs_a_session(tmp_path, plug):
    srv = Server(tmp_path)
    assert srv.client().get(f"{API}/addons").status_code == 401
    srv.setup_admin()
    assert srv.web.get(f"{API}/addons").json() == []


def test_on_change_gets_committed_changes_off_the_request_path(tmp_path, plug):
    seen = []
    plug.append(FakeEntryPoint("spy", lambda ctx: ctx.on_change(lambda changes: seen.append(changes))))

    def boom(ctx):
        ctx.on_change(lambda changes: 1 / 0)  # must not break anything

    plug.append(FakeEntryPoint("boom", boom))
    a = make_api(tmp_path)
    a.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "Milk"))
    a.app.state.addons.flush()
    flat = [c for batch in seen for c in batch]
    title = next(c for c in flat if c["field"] == "title")
    assert title == {"entity": "tasks", "id": "t1", "field": "title", "value": "Milk", "hlc": ch("x", "x", "x", 0)["hlc"],
                     "origin": "aaa", "listId": "l1", "scopeUserId": None, "userId": "alice"}
    assert a.pull("alice")["cursor"] > 0  # requests worked despite the failing callback


def test_write_uses_the_change_path_and_notifies(tmp_path, plug):
    ctxs, seen = [], []
    plug.append(FakeEntryPoint("my-addon", lambda ctx: (ctxs.append(ctx), ctx.on_change(lambda c: seen.append(c)))))
    a = make_api(tmp_path)
    a.push("alice", ch("lists", "l1", "name", "Home"))
    a.app.state.addons.flush()
    seen.clear()
    notified = []
    a.app.state.hub.connected = lambda: {"alice"}
    a.app.state.hub.notify = lambda users: notified.append(users)

    results = ctxs[0].write("alice", [{"entity": "tasks", "id": "t9", "field": "listId", "value": "l1"},
                                      {"entity": "tasks", "id": "t9", "field": "title", "value": "From add-on"}])
    assert statuses(results) == ["accepted", "accepted"]
    pulled = {c["field"]: c for c in a.pull("alice")["changes"] if c["id"] == "t9"}
    assert pulled["title"]["value"] == "From add-on" and pulled["title"]["hlc"].endswith(":my-addon")
    assert notified == [{"alice"}]
    a.app.state.addons.flush()
    assert {c["origin"] for batch in seen for c in batch} == {"my-addon"}
    assert {c["userId"] for batch in seen for c in batch} == {"alice"}
    # authorization is the user's: a stranger's list is refused
    bad = ctxs[0].write("mallory", [{"entity": "tasks", "id": "t8", "field": "listId", "value": "l1"}])
    assert statuses(bad) == ["rejected"]


def test_webhook_url_is_validated_like_ntfy(api):  # noqa: F811
    ok = api.push("alice", ch("userSettings", "alice", "webhookUrl", "https://hooks.example.org/x"))
    assert statuses(ok) == ["accepted"]
    for bad in ("http://hooks.example.org/x", "not a url", 5):
        assert statuses(api.push("alice", ch("userSettings", "alice", "webhookUrl", bad, "001700000000000:00009:aaa"))) == ["rejected"]
    assert statuses(api.push("alice", ch("userSettings", "alice", "webhookUrl", None, "001700000000000:00010:aaa"))) == ["accepted"]


def test_webhook_posts_only_the_members_changes(tmp_path, plug, monkeypatch):
    sent = []
    monkeypatch.setattr(listhaven_webhook, "post", lambda url, body: sent.append((url, json.loads(body))))
    plug.append(FakeEntryPoint("webhook", listhaven_webhook.setup))
    a = make_api(tmp_path)
    a.push("alice", ch("lists", "l1", "name", "Home"), ch("userSettings", "alice", "webhookUrl", "https://hooks.example.org/alice"))
    a.push("bob", ch("lists", "l2", "name", "Bobs"), ch("userSettings", "bob", "webhookUrl", "https://hooks.example.org/bob"))
    a.push("carol", ch("userSettings", "carol", "ntfyUrl", "https://ntfy.example.org/c"))  # no webhook
    a.app.state.addons.flush()
    sent.clear()

    a.push("bob", ch("tasks", "t1", "listId", "l2"), ch("tasks", "t1", "title", "Secret"))
    a.app.state.addons.flush()
    assert [u for u, _ in sent] == ["https://hooks.example.org/bob"]
    body = sent[0][1]
    assert {(c["entity"], c["field"], c["listId"]) for c in body["changes"]} == {("tasks", "listId", "l2"), ("tasks", "title", "l2")}

    sent.clear()
    a.add_member("l2", "alice", "viewer")
    a.push("bob", ch("tasks", "t1", "title", "Shared now", "001700000000000:00002:aaa"))
    a.app.state.addons.flush()
    assert sorted(u for u, _ in sent) == ["https://hooks.example.org/alice", "https://hooks.example.org/bob"]

    sent.clear()
    db = connect(a.app.state.db_path)
    db.execute("INSERT INTO users (id, created_at, locked_at) VALUES ('alice', 0, 1)")
    db.close()
    a.push("bob", ch("tasks", "t1", "title", "Not for a locked account", "001700000000000:00003:aaa"))
    a.app.state.addons.flush()
    assert [u for u, _ in sent] == ["https://hooks.example.org/bob"]


def test_webhook_failure_is_logged_not_raised(tmp_path, plug, monkeypatch, caplog):
    def fail(url, body):
        raise OSError("down")

    monkeypatch.setattr(listhaven_webhook, "post", fail)
    plug.append(FakeEntryPoint("webhook", listhaven_webhook.setup))
    a = make_api(tmp_path)
    a.push("alice", ch("lists", "l1", "name", "Home"), ch("userSettings", "alice", "webhookUrl", "https://hooks.example.org/a"))
    a.app.state.addons.flush()
    assert "webhook" in caplog.text and "down" in caplog.text
