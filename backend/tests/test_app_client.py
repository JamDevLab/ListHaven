"""What the Android app needs: device token, bearer access, CORS for https://localhost, health version."""

import pytest

from test_accounts import API, PASSWORD, Server
from test_api import ch

TOKEN_HEADER = {"X-ListHaven-Token": "1"}


@pytest.fixture
def srv(tmp_path):
    return Server(tmp_path)


def bearer(token):
    return {"Authorization": f"Bearer {token}"}


def test_token_only_when_asked_and_cookie_stays(srv):
    plain = srv.setup_admin()
    assert "token" not in plain.json()
    r = srv.client().post(f"{API}/auth/login", json={"handle": "admin", "password": PASSWORD}, headers=TOKEN_HEADER)
    assert r.status_code == 200
    assert r.json()["token"] in r.headers["set-cookie"]


def test_setup_register_and_invite_register_return_a_token(srv):
    r = srv.web.post(f"{API}/auth/setup", headers=TOKEN_HEADER, json={
        "code": srv.app.state.setup_code, "handle": "admin", "displayName": "A", "password": PASSWORD})
    assert r.status_code == 200 and r.json()["token"]
    r = srv.client().post(f"{API}/auth/register", headers=TOKEN_HEADER, json={
        "token": srv.invite()["token"], "handle": "bob", "displayName": "Bob", "password": PASSWORD})
    assert r.status_code == 200 and r.json()["token"]
    srv.app.state.open_registration = True
    srv.web.post(f"{API}/sync/push", json={"changes": [ch("lists", "l1", "name", "x")]})
    link = srv.web.post(f"{API}/lists/l1/invites", json={"role": "editor", "registrations": 1})
    assert link.status_code == 200, link.text
    r = srv.client().post(f"{API}/list-invites/{link.json()['token']}/register", headers=TOKEN_HEADER, json={
        "handle": "carol", "displayName": "Carol", "password": PASSWORD})
    assert r.status_code == 200 and r.json()["token"]


def test_bearer_reaches_me_and_sync_and_logout_revokes(srv):
    srv.setup_admin()
    token = srv.client().post(
        f"{API}/auth/login", json={"handle": "admin", "password": PASSWORD}, headers=TOKEN_HEADER).json()["token"]
    app = srv.client()  # no cookie
    assert app.get(f"{API}/me", headers=bearer(token)).json()["handle"] == "admin"
    assert app.get(f"{API}/sync/pull", headers=bearer(token)).status_code == 200
    assert app.get(f"{API}/me", headers=bearer("wrong")).status_code == 401
    assert app.post(f"{API}/auth/logout", headers=bearer(token)).status_code == 204
    assert app.get(f"{API}/me", headers=bearer(token)).status_code == 401
    assert srv.web.get(f"{API}/me").status_code == 200  # the browser session is another one


def test_cors_only_for_the_app_origin(srv):
    def preflight(origin):
        return srv.client().options(f"{API}/sync/push", headers={
            "Origin": origin, "Access-Control-Request-Method": "POST",
            "Access-Control-Request-Headers": "authorization,content-type,x-listhaven-token"})

    ok = preflight("https://localhost")
    assert ok.status_code == 200
    assert ok.headers["access-control-allow-origin"] == "https://localhost"
    assert "access-control-allow-credentials" not in ok.headers
    assert "access-control-allow-origin" not in preflight("https://evil.example").headers
    assert "access-control-allow-origin" not in srv.client().get(
        f"{API}/health", headers={"Origin": "https://evil.example"}).headers


def test_the_app_may_use_every_method_of_the_api(srv):
    methods = {m.upper() for path in srv.app.openapi()["paths"].values() for m in path}
    ok = srv.client().options(f"{API}/me/avatar", headers={"Origin": "https://localhost", "Access-Control-Request-Method": "PUT"})
    assert ok.status_code == 200
    assert methods <= set(ok.headers["access-control-allow-methods"].split(", "))


def test_health_has_the_version(srv):
    body = srv.web.get(f"{API}/health").json()
    assert body["status"] == "ok" and body["version"].count(".") == 2
