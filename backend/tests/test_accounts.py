"""Accounts through real cookies (no current_user override): setup/login, invites, rate limit."""

import sqlite3

import pytest
from fastapi.testclient import TestClient

from listhaven import restore
from listhaven.app import create_app

START = 1_700_000_000_000  # ms
HOUR = 3600 * 1000
MINUTE = 60 * 1000
DAY = 24 * HOUR
PASSWORD = "correct horse"
API = "/api/v1"


class Server:
    def __init__(self, tmp_path):
        self.clock = [START]
        self.db_path = str(tmp_path / "test.db")
        self.app = create_app(self.db_path, now=lambda: self.clock[0])
        self.web = self.client()

    def client(self):
        # Secure cookies are only sent back over https
        return TestClient(self.app, base_url="https://testserver")

    def setup_admin(self):
        r = self.web.post(f"{API}/auth/setup", json={
            "code": self.app.state.setup_code, "handle": "Admin", "displayName": "The Admin", "password": PASSWORD})
        assert r.status_code == 200, r.text
        return r

    def invite(self, client=None):
        r = (client or self.web).post(f"{API}/admin/invites")
        assert r.status_code == 200, r.text
        return r.json()

    def register(self, client, token, handle="bob", password=PASSWORD):
        return client.post(f"{API}/auth/register", json={
            "token": token, "handle": handle, "displayName": "Bob", "password": password})


@pytest.fixture
def srv(tmp_path):
    return Server(tmp_path)


def test_setup_login_logout_flow(srv):
    assert srv.web.get(f"{API}/me").status_code == 401

    wrong = srv.web.post(f"{API}/auth/setup", json={
        "code": "nope", "handle": "admin", "displayName": "A", "password": PASSWORD})
    assert wrong.status_code == 403

    r = srv.setup_admin()
    me = r.json()
    assert {k: v for k, v in me.items() if k != "id"} == {"handle": "admin", "displayName": "The Admin", "isAdmin": True, "avatar": {"color": "red"}}
    assert len(me["id"]) == 36
    cookie = r.headers["set-cookie"]
    for part in ("lh_session=", "HttpOnly", "Secure", "SameSite=lax", "Path=/api", "Max-Age=7776000"):
        assert part in cookie
    assert "password" not in r.text
    assert srv.web.get(f"{API}/me").json() == me

    # the code is gone after setup
    again = srv.web.post(f"{API}/auth/setup", json={
        "code": "x", "handle": "other", "displayName": "O", "password": PASSWORD})
    assert again.status_code == 409
    assert srv.app.state.setup_code is None

    # the session works for sync, a fresh browser has none
    other = srv.client()
    assert other.get(f"{API}/sync/pull").status_code == 401
    assert other.post(f"{API}/sync/push", json={"changes": []}).status_code == 401
    assert srv.web.post(f"{API}/sync/push", json={"changes": []}).json()["results"] == []
    assert srv.web.get(f"{API}/sync/pull").json() == {"changes": [], "cursor": 0, "more": False}

    # login: handle is case-insensitive, unknown handle and wrong password look the same
    bad_pw = other.post(f"{API}/auth/login", json={"handle": "admin", "password": "wrong password"})
    unknown = other.post(f"{API}/auth/login", json={"handle": "ghost", "password": "wrong password"})
    assert (bad_pw.status_code, bad_pw.json()) == (401, {"detail": "invalid handle or password"})
    assert (unknown.status_code, unknown.json()) == (401, bad_pw.json())
    ok = other.post(f"{API}/auth/login", json={"handle": "ADMIN", "password": PASSWORD})
    assert ok.status_code == 200 and ok.json() == me
    assert other.get(f"{API}/me").json() == me

    # logout ends only that session
    assert other.post(f"{API}/auth/logout").status_code == 204
    assert other.get(f"{API}/me").status_code == 401
    assert srv.web.get(f"{API}/me").status_code == 200


def test_session_expires_90_days_after_last_use(srv):
    srv.setup_admin()
    srv.clock[0] += 80 * DAY
    assert srv.web.get(f"{API}/me").status_code == 200  # refreshes last_used
    srv.clock[0] += 80 * DAY  # 160 days after login, but only 80 after last use
    assert srv.web.get(f"{API}/me").status_code == 200
    srv.clock[0] += 90 * DAY + 1
    assert srv.web.get(f"{API}/me").status_code == 401


def test_session_tokens_are_stored_hashed(srv):
    srv.setup_admin()
    token = srv.web.cookies["lh_session"]
    db = sqlite3.connect(srv.db_path)
    stored = [r[0] for r in db.execute("SELECT token_hash FROM sessions")]
    hashes = [r[0] for r in db.execute("SELECT password_hash FROM users")]
    db.close()
    assert len(stored) == 1 and stored[0] != token and len(stored[0]) == 64
    assert hashes[0].startswith("$argon2id$")


def test_setup_not_offered_when_an_account_exists(srv, tmp_path):
    srv.setup_admin()
    restarted = create_app(srv.db_path, now=lambda: START)
    assert restarted.state.setup_code is None


def test_invite_flow(srv):
    srv.setup_admin()
    invite = srv.invite()
    assert invite["expiresAt"] == START + 7 * DAY
    token = invite["token"]

    guest = srv.client()
    assert guest.get(f"{API}/auth/invites/{token}").json() == {"expiresAt": START + 7 * DAY}
    r = srv.register(guest, token, handle="Bob")
    assert r.status_code == 200
    assert {k: v for k, v in r.json().items() if k != "id"} == {"handle": "bob", "displayName": "Bob", "isAdmin": False, "avatar": {"color": "orange"}}
    assert guest.get(f"{API}/me").json()["handle"] == "bob"

    # single use
    assert guest.get(f"{API}/auth/invites/{token}").status_code == 404
    assert srv.register(srv.client(), token, handle="carol").status_code == 404

    # a normal user cannot create invites, anonymous gets 401
    assert guest.post(f"{API}/admin/invites").status_code == 403
    assert srv.client().post(f"{API}/admin/invites").status_code == 401

    # bob can log in with the password he chose
    assert srv.client().post(f"{API}/auth/login", json={"handle": "bob", "password": PASSWORD}).status_code == 200


def test_invite_unknown_expired_and_taken_handle(srv):
    srv.setup_admin()
    guest = srv.client()
    assert guest.get(f"{API}/auth/invites/unknown").status_code == 404
    assert srv.register(guest, "unknown").status_code == 404

    token = srv.invite()["token"]
    srv.clock[0] += 7 * DAY + 1
    assert guest.get(f"{API}/auth/invites/{token}").status_code == 404
    assert srv.register(guest, token).status_code == 404

    srv.clock[0] = START
    fresh = srv.invite()["token"]
    taken = srv.register(guest, fresh, handle="ADMIN")
    assert taken.status_code == 409
    # a failed registration does not burn the invite
    assert srv.register(guest, fresh, handle="bob").status_code == 200


def test_validation_rejects_bad_input(srv):
    code = srv.app.state.setup_code
    base = {"code": code, "handle": "admin", "displayName": "A", "password": PASSWORD}
    for bad in ({"handle": "a"}, {"handle": "has space"}, {"displayName": ""}, {"password": "short"}):
        assert srv.web.post(f"{API}/auth/setup", json={**base, **bad}).status_code == 422


def test_rate_limit_sixth_failed_login_is_429(srv):
    srv.setup_admin()
    guest = srv.client()
    bad = {"handle": "admin", "password": "wrong password"}
    assert [guest.post(f"{API}/auth/login", json=bad).status_code for _ in range(5)] == [401] * 5
    assert guest.post(f"{API}/auth/login", json=bad).status_code == 429
    # blocked even with the right password until the window has passed
    good = {"handle": "admin", "password": PASSWORD}
    assert guest.post(f"{API}/auth/login", json=good).status_code == 429
    srv.clock[0] += 15 * 60 * 1000
    assert guest.post(f"{API}/auth/login", json=good).status_code == 200


def test_rate_limit_applies_to_setup_code_guessing(srv):
    body = {"code": "guess", "handle": "admin", "displayName": "A", "password": PASSWORD}
    assert [srv.web.post(f"{API}/auth/setup", json=body).status_code for _ in range(6)] == [403] * 5 + [429]


def test_setup_status_tells_the_app_whether_to_offer_setup(srv):
    assert srv.web.get(f"{API}/auth/setup").json() == {"needed": True, "requireLogin": True, "openRegistration": False, "oidc": None}
    srv.setup_admin()
    assert srv.web.get(f"{API}/auth/setup").json() == {"needed": False, "requireLogin": True, "openRegistration": False, "oidc": None}


@pytest.mark.parametrize(("value", "expected"), [("1", True), ("", True), ("typo", True), ("0", False), ("False", False), ("no", False)])
def test_sign_in_is_required_unless_turned_off(tmp_path, monkeypatch, value, expected):
    """LISTHAVEN_REQUIRE_LOGIN tells the app not to offer use without an account; only a clear no turns it off."""
    monkeypatch.setenv("LISTHAVEN_REQUIRE_LOGIN", value)
    assert Server(tmp_path).web.get(f"{API}/auth/setup").json()["requireLogin"] is expected


def test_admin_page_is_for_the_admin_only(srv):
    srv.setup_admin()
    guest = srv.client()
    srv.register(guest, srv.invite()["token"])
    for client, status in ((guest, 403), (srv.client(), 401)):
        assert client.get(f"{API}/admin/overview").status_code == status
        assert client.post(f"{API}/admin/backup", json={"password": PASSWORD}).status_code == status
    seen = srv.web.get(f"{API}/admin/overview").json()
    assert [(u["handle"], u["isAdmin"], u["devices"]) for u in seen["users"]] == [("admin", True, 1), ("bob", False, 1)]
    assert seen["databaseBytes"] > 0
    assert PASSWORD not in str(seen) and "hash" not in str(seen).lower()


def test_backup_needs_the_password_and_can_be_restored(srv, tmp_path, monkeypatch):
    srv.setup_admin()
    assert srv.web.post(f"{API}/admin/backup", json={"password": "wrong one"}).status_code == 403
    r = srv.web.post(f"{API}/admin/backup", json={"password": PASSWORD})
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    (tmp_path / "b.db").write_bytes(r.content)
    monkeypatch.setenv("LISTHAVEN_DB", str(tmp_path / "new.db"))
    assert restore.main([str(tmp_path / "b.db")]) == 0
    db = sqlite3.connect(tmp_path / "new.db")
    assert db.execute("SELECT handle FROM users").fetchall() == [("admin",)]
    db.close()


def test_reset_link_sets_a_new_password_once(srv):
    srv.setup_admin()
    guest = srv.client()
    srv.register(guest, srv.invite()["token"])
    make = lambda client=srv.web, handle="bob", password=PASSWORD: client.post(f"{API}/admin/password-resets", json={"handle": handle, "password": password})
    use = lambda token, password="a brand new one": srv.client().post(f"{API}/auth/password-reset", json={"token": token, "password": password})
    login = lambda password: srv.client().post(f"{API}/auth/login", json={"handle": "bob", "password": password}).status_code

    assert make(guest).status_code == 403 and make(srv.client()).status_code == 401
    assert make(password="wrong one").status_code == 403
    assert make(handle="ghost").status_code == 404 and make(handle="admin").status_code == 409

    old, new = make().json()["token"], make().json()["token"]
    assert srv.client().get(f"{API}/auth/password-resets/{old}").status_code == 404  # replaced by the newer link
    assert srv.client().get(f"{API}/auth/password-resets/{new}").json() == {"handle": "bob", "expiresAt": START + DAY}
    assert use(new, "short").status_code == 422
    assert login(PASSWORD) == 200 and guest.get(f"{API}/me").status_code == 200  # nothing changes before it is used

    assert use(new).status_code == 204
    assert guest.get(f"{API}/me").status_code == 401 and srv.web.get(f"{API}/me").status_code == 200
    assert login(PASSWORD) == 401 and login("a brand new one") == 200
    assert use(new).status_code == 404

    late = make().json()["token"]
    srv.clock[0] += DAY + 1
    assert use(late).status_code == 404
