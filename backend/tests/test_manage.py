"""An admin locks, deletes and promotes other accounts; ranks keep admins from pushing each other out."""

import sqlite3

import pytest

from listhaven.db import MIGRATIONS, connect
from listhaven.reminders.store import send_due_reminders
from test_accounts import API, PASSWORD, START, Server
from test_api import ch
from test_sharing import L, account, link, push, roles, shared


@pytest.fixture
def srv(tmp_path):
    return Server(tmp_path)


def act(client, action, handle, password=PASSWORD):
    return client.post(f"{API}/admin/accounts/{action}", json={"handle": handle, "password": password}).status_code


def login(srv, handle):
    return srv.client().post(f"{API}/auth/login", json={"handle": handle, "password": PASSWORD}).status_code


def join(client, srv, **kw):
    assert client.post(f"{API}/list-invites/{link(srv, **kw)['token']}/accept").status_code == 200


def rows(srv, sql, *args):
    db = sqlite3.connect(srv.db_path)
    try:
        return db.execute(sql, args).fetchall()
    finally:
        db.close()


def test_a_locked_account_is_shut_out_and_comes_back_with_its_data(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    push(bob, ch("lists", "own", "name", "Mine"), ch("tasks", "T1", "listId", "own"), ch("tasks", "T1", "title", "x"),
         ch("reminders", f"T1:{bob_id}", "remindAt", START - 1), ch("userSettings", bob_id, "ntfyUrl", "https://ntfy.example/t"))
    token = {"Authorization": f"Bearer {bob.post(f'{API}/me/tokens', json={'name': 'script'}).json()['token']}"}
    reset = srv.web.post(f"{API}/admin/password-resets", json={"handle": "bob", "password": PASSWORD}).json()["token"]
    by_token = lambda: srv.client().get(f"{API}/me", headers=token).status_code
    assert by_token() == 200

    assert act(srv.web, "lock", "bob", "wrong one") == 403 and login(srv, "bob") == 200
    assert act(srv.web, "lock", "bob") == 204
    assert bob.get(f"{API}/me").status_code == 401 and by_token() == 401
    assert login(srv, "bob") == 403  # right password: the app can say why
    assert srv.client().get(f"{API}/auth/password-resets/{reset}").status_code == 404
    assert srv.web.post(f"{API}/admin/password-resets", json={"handle": "bob", "password": PASSWORD}).status_code == 409
    sent = []
    db = sqlite3.connect(srv.db_path, isolation_level=None)
    db.row_factory = sqlite3.Row
    send_due_reminders(db, START, lambda *a: sent.append(a))
    assert sent == []

    assert act(srv.web, "unlock", "bob") == 204
    assert login(srv, "bob") == 200 and by_token() == 200
    send_due_reminders(db, START, lambda *a: sent.append(a))
    assert len(sent) == 1
    db.close()


def test_deleting_an_account_removes_its_data_but_no_shared_list(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    eva, _ = account(srv, "eva")
    push(bob, ch("lists", "own", "name", "Private"), ch("tasks", "P", "listId", "own"), ch("tasks", "P", "title", "secret"),
         ch("lists", "both", "name", "Ours"), ch("tasks", "O", "listId", "both"), ch("tasks", "O", "title", "stays"))
    token = bob.post(f"{API}/lists/both/invites", json={"role": "viewer"}).json()["token"]
    assert eva.post(f"{API}/list-invites/{token}/accept").status_code == 200
    seq = max(rows(srv, "SELECT MAX(seq) FROM fields"))[0]

    assert act(srv.web, "delete", "bob") == 204
    assert login(srv, "bob") == 401 and bob.get(f"{API}/me").status_code == 401
    assert roles(eva, "both") == {"eva": "owner"}
    pulled = eva.get(f"{API}/sync/pull").json()["changes"]
    assert any(c["value"] == "stays" for c in pulled)
    assert rows(srv, "SELECT 1 FROM fields WHERE scope_user_id = ? OR scope_list_id = 'own'", bob_id) == []
    for table in ("sessions", "api_tokens", "memberships", "password_resets"):
        assert rows(srv, f"SELECT 1 FROM {table} WHERE user_id = ?", bob_id) == []
    # A device that has seen `seq` must not miss what comes next.
    push(srv.web, ch("tasks", "T", "note", "new"))
    assert rows(srv, "SELECT seq FROM fields WHERE entity_id = 'T' AND field = 'note'")[0][0] > seq
    # The name is free again and opens nothing old.
    assert srv.register(srv.client(), srv.invite()["token"], handle="bob").json()["id"] != bob_id


def test_admins_act_only_on_lower_ranks(srv):
    srv.setup_admin()
    bob, _ = account(srv, "bob")
    eva, _ = account(srv, "eva")
    account(srv, "ina")
    assert act(bob, "lock", "ina") == 403
    assert act(srv.web, "make-admin", "bob") == 204 and act(srv.web, "make-admin", "eva") == 204

    overview = bob.get(f"{API}/admin/overview").json()
    assert {u["handle"]: u["mayManage"] for u in overview["users"]} == {"admin": False, "bob": False, "eva": False, "ina": True}
    assert (overview["isMainAdmin"], overview["backups"]) == (False, [])
    for action in ("lock", "delete", "remove-admin"):
        assert [act(bob, action, h) for h in ("admin", "eva", "bob")] == [409, 409, 409]
        assert act(srv.web, action, "admin") == 409
    assert act(bob, "make-admin", "ina") == 409  # only the main admin hands out the role
    for handle in ("admin", "eva"):
        assert bob.post(f"{API}/admin/password-resets", json={"handle": handle, "password": PASSWORD}).status_code == 409
    assert bob.post(f"{API}/admin/backup", json={"password": PASSWORD}).status_code == 403
    assert bob.post(f"{API}/admin/backups").status_code == 403
    assert act(bob, "lock", "ina") == 204 and act(srv.web, "make-admin", "ina") == 409

    # Without the role, the links made with it are gone too.
    invite = srv.invite(bob)["token"]
    assert act(srv.web, "remove-admin", "bob") == 204
    assert bob.get(f"{API}/admin/overview").status_code == 403 and bob.get(f"{API}/me").status_code == 200
    assert srv.register(srv.client(), invite, handle="sneaky").status_code == 404


JPEG = "data:image/jpeg;base64,/9j/4AAQ"


def test_everyone_changes_their_own_picture_and_admins_those_of_lower_ranks(srv):
    shared(srv)
    bob, _ = account(srv, "bob")
    join(bob, srv)
    seen = lambda: {m["handle"]: m["avatar"] for m in srv.web.get(f"{API}/lists/{L}/members").json()}  # noqa: E731
    assert {h: a["color"] for h, a in seen().items()} == {"admin": "red", "bob": "orange"}

    assert bob.put(f"{API}/me/avatar", json={"color": "teal", "letters": " B1 ", "image": JPEG}).status_code == 204
    assert seen()["bob"] == bob.get(f"{API}/me").json()["avatar"] == {"color": "teal", "letters": "B1", "image": JPEG}
    # Other members' apps show it, so only a small JPEG gets in.
    for bad in ({"color": "pink"}, {"letters": "A"}, *({"color": "red", "image": i} for i in (
        "https://evil.test/x.jpg", "data:image/svg+xml;base64,AAAA", f"{JPEG}\n", f'{JPEG}" onerror="x', JPEG + "A" * 20_000))):
        assert bob.put(f"{API}/me/avatar", json=bad).status_code == 422

    of = lambda client, handle: client.put(f"{API}/admin/accounts/{handle}/avatar", json={"color": "blue"}).status_code  # noqa: E731
    assert of(bob, "admin") == 403 and of(srv.web, "nobody") == 404
    assert of(srv.web, "bob") == 204 and seen()["bob"] == {"color": "blue", "letters": None, "image": None}
    act(srv.web, "make-admin", "bob")
    assert of(bob, "admin") == 409
    assert [u["avatar"]["color"] for u in bob.get(f"{API}/admin/overview").json()["users"]] == ["red", "blue"]


def test_accounts_from_before_get_a_colour_each(srv):
    srv.setup_admin()
    account(srv, "bob")
    db = connect(srv.db_path)
    db.execute("ALTER TABLE users DROP COLUMN avatar")
    db.executescript((MIGRATIONS / "0013-avatars.sql").read_text())
    db.close()
    assert sorted(u["avatar"]["color"] for u in srv.web.get(f"{API}/admin/overview").json()["users"]) == ["orange", "red"]
