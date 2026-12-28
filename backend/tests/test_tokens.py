"""API tokens: management only by session, Bearer use, read-only, Basic helper for CalDAV."""

import base64
import sqlite3

import pytest

from listhaven.accounts.tokens import basic_user
from test_accounts import API, MINUTE, Server
from test_app_client import bearer


@pytest.fixture
def srv(tmp_path):
    s = Server(tmp_path)
    s.setup_admin()
    return s


def make(srv, name="HA", read_only=False):
    r = srv.web.post(f"{API}/me/tokens", json={"name": name, "readOnly": read_only})
    assert r.status_code == 200, r.text
    return r.json()


def test_create_list_revoke(srv):
    t = make(srv)
    assert t["token"].startswith("lh_") and t["name"] == "HA" and t["readOnly"] is False
    listed = srv.web.get(f"{API}/me/tokens").json()
    assert listed == [{"id": t["id"], "name": "HA", "readOnly": False, "createdAt": t["createdAt"], "lastUsedAt": None}]
    assert t["token"] not in srv.web.get(f"{API}/me/tokens").text
    db = sqlite3.connect(srv.db_path)
    assert t["token"] not in str(db.execute("SELECT * FROM api_tokens").fetchall())  # stored hashed
    assert srv.web.delete(f"{API}/me/tokens/{t['id']}").status_code == 204
    assert srv.web.get(f"{API}/me/tokens").json() == []
    assert srv.web.delete(f"{API}/me/tokens/{t['id']}").status_code == 404


def test_bearer_works_until_revoked_and_last_used_is_throttled(srv):
    t = make(srv)
    app = srv.client()
    assert app.get(f"{API}/me", headers=bearer(t["token"])).json()["handle"] == "admin"
    first = srv.web.get(f"{API}/me/tokens").json()[0]["lastUsedAt"]
    assert first == srv.clock[0]
    srv.clock[0] += MINUTE // 2
    app.get(f"{API}/me", headers=bearer(t["token"]))
    assert srv.web.get(f"{API}/me/tokens").json()[0]["lastUsedAt"] == first
    srv.clock[0] += MINUTE
    app.get(f"{API}/me", headers=bearer(t["token"]))
    assert srv.web.get(f"{API}/me/tokens").json()[0]["lastUsedAt"] == srv.clock[0]
    srv.web.delete(f"{API}/me/tokens/{t['id']}")
    assert app.get(f"{API}/me", headers=bearer(t["token"])).status_code == 401


def test_read_only_token_cannot_write(srv):
    t = make(srv, read_only=True)
    app = srv.client()
    h = bearer(t["token"])
    assert app.get(f"{API}/sync/pull", headers=h).status_code == 200
    assert app.post(f"{API}/sync/push", headers=h, json={"changes": []}).status_code == 403
    assert srv.web.post(f"{API}/sync/push", json={"changes": []}).status_code == 200  # the session still can


def test_tokens_cannot_manage_tokens(srv):
    full = make(srv)
    app = srv.client()
    h = bearer(full["token"])
    assert app.get(f"{API}/me/tokens", headers=h).status_code == 403
    assert app.post(f"{API}/me/tokens", headers=h, json={"name": "x", "readOnly": False}).status_code == 403
    assert app.delete(f"{API}/me/tokens/{full['id']}", headers=h).status_code == 403
    assert srv.client().get(f"{API}/me/tokens").status_code == 401


def test_tokens_are_per_user(srv):
    t = make(srv)
    bob = srv.client()
    srv.register(bob, srv.invite()["token"])
    assert bob.get(f"{API}/me/tokens").json() == []
    assert bob.delete(f"{API}/me/tokens/{t['id']}").status_code == 404


def test_basic_user_helper(srv):
    t = make(srv, read_only=True)
    db = sqlite3.connect(srv.db_path)
    db.row_factory = sqlite3.Row

    def basic(handle, token):
        return "Basic " + base64.b64encode(f"{handle}:{token}".encode()).decode()

    uid = srv.web.get(f"{API}/me").json()["id"]
    assert basic_user(db, basic("Admin", t["token"]), srv.clock[0]) == (uid, True)
    assert basic_user(db, basic("bob", t["token"]), srv.clock[0]) is None
    assert basic_user(db, basic("admin", "lh_wrong"), srv.clock[0]) is None
    assert basic_user(db, "Bearer x", srv.clock[0]) is None
    assert basic_user(db, None, srv.clock[0]) is None
