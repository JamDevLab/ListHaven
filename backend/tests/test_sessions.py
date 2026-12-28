"""New password, the list of signed-in devices, and the reset command."""

import sqlite3

from listhaven import reset_password
from test_accounts import API, PASSWORD, srv  # noqa: F401
from test_caldav import env  # noqa: F401

NEW = "a brand new one"


def sign_in(srv, password=PASSWORD, agent="Phone"):  # noqa: F811
    client = srv.client()
    r = client.post(f"{API}/auth/login", json={"handle": "admin", "password": password}, headers={"user-agent": agent})
    return client, r.status_code


def subscribe(client, endpoint):
    r = client.post(f"{API}/push/subscribe", json={"endpoint": endpoint, "keys": {"p256dh": "a", "auth": "b"}})
    assert r.status_code == 204


def endpoints(srv):  # noqa: F811
    db = sqlite3.connect(srv.db_path)
    try:
        return {r[0] for r in db.execute("SELECT endpoint FROM push_subs")}
    finally:
        db.close()


def test_a_lost_device_can_be_signed_out(srv):  # noqa: F811
    srv.setup_admin()
    phone, _ = sign_in(srv)
    subscribe(phone, "https://push.example/phone")
    subscribe(srv.web, "https://push.example/web")
    sessions = srv.web.get(f"{API}/me/sessions").json()
    assert [(s["device"], s["current"]) for s in sessions if s["device"] == "Phone"] == [("Phone", False)]
    assert sum(s["current"] for s in sessions) == 1
    lost = next(s["id"] for s in sessions if not s["current"])
    assert srv.web.delete(f"{API}/me/sessions/{lost}").status_code == 204
    assert phone.get(f"{API}/me").status_code == 401
    assert srv.web.get(f"{API}/me").status_code == 200
    assert endpoints(srv) == {"https://push.example/web"}  # its notifications end too


def test_a_device_can_be_named(srv):  # noqa: F811
    srv.setup_admin()
    phone, _ = sign_in(srv)
    mine = next(s["id"] for s in phone.get(f"{API}/me/sessions").json() if s["current"])
    named = lambda: next(s["name"] for s in srv.web.get(f"{API}/me/sessions").json() if s["id"] == mine)  # noqa: E731
    assert named() is None
    assert srv.web.patch(f"{API}/me/sessions/{mine}", json={"name": " Kitchen tablet "}).status_code == 204
    assert named() == "Kitchen tablet"
    assert srv.web.patch(f"{API}/me/sessions/{mine}", json={"name": "x" * 65}).status_code == 422
    assert srv.web.patch(f"{API}/me/sessions/{mine}", json={"name": " "}).status_code == 204
    assert named() is None


def test_an_old_session_gets_its_user_agent(srv):  # noqa: F811
    srv.setup_admin()
    phone, _ = sign_in(srv)
    with sqlite3.connect(srv.db_path) as db:
        db.execute("UPDATE sessions SET device = NULL")
    db.close()
    mine = next(s for s in phone.get(f"{API}/me/sessions", headers={"user-agent": "New phone"}).json() if s["current"])
    assert mine["device"] == "New phone"


def test_someone_elses_session_is_not_found(env):  # noqa: F811
    mine = env.web.get(f"{API}/me/sessions").json()[0]["id"]
    bob = env.client()
    env.register(bob, env.invite()["token"], handle="bob2")
    assert bob.delete(f"{API}/me/sessions/{mine}").status_code == 404
    assert bob.patch(f"{API}/me/sessions/{mine}", json={"name": "x"}).status_code == 404
    assert env.web.get(f"{API}/me").status_code == 200


def test_sign_out_ends_web_push(srv):  # noqa: F811
    srv.setup_admin()
    subscribe(srv.web, "https://push.example/web")
    srv.web.post(f"{API}/auth/logout")
    assert endpoints(srv) == set()


def test_new_password_signs_out_the_other_devices(srv):  # noqa: F811
    srv.setup_admin()
    phone, _ = sign_in(srv)
    wrong = srv.web.post(f"{API}/me/password", json={"currentPassword": "nope", "newPassword": NEW})
    assert wrong.status_code == 403
    assert srv.web.post(f"{API}/me/password", json={"currentPassword": PASSWORD, "newPassword": "short"}).status_code == 422
    assert srv.web.post(f"{API}/me/password", json={"currentPassword": PASSWORD, "newPassword": NEW}).status_code == 204
    assert srv.web.get(f"{API}/me").status_code == 200
    assert phone.get(f"{API}/me").status_code == 401
    assert (sign_in(srv)[1], sign_in(srv, NEW)[1]) == (401, 200)


def test_api_token_manages_neither_password_nor_sessions(env):  # noqa: F811
    client, bearer = env.client(), {"Authorization": f"Bearer {env.dav.token}"}
    assert client.get(f"{API}/me/sessions", headers=bearer).status_code == 403
    assert client.post(f"{API}/me/password", json={"currentPassword": PASSWORD, "newPassword": NEW}, headers=bearer).status_code == 403


def test_reset_command(srv, monkeypatch, capsys, tmp_path):  # noqa: F811
    srv.setup_admin()
    monkeypatch.setenv("LISTHAVEN_DB", srv.db_path)
    assert reset_password.main(["nobody"]) == 1
    assert reset_password.main(["Admin"]) == 0
    password = capsys.readouterr().out.strip().rsplit(" ", 1)[1]
    assert srv.web.get(f"{API}/me").status_code == 401
    assert sign_in(srv, password)[1] == 200
    missing = tmp_path / "missing.db"
    monkeypatch.setenv("LISTHAVEN_DB", str(missing))
    assert reset_password.main(["admin"]) == 1 and not missing.exists()
