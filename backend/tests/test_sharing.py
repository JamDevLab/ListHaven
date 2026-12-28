"""Members and list invite links through the HTTP API with real cookies."""

import pytest

from test_accounts import API, DAY, PASSWORD, Server
from test_api import H1, H2, ch

L = "list1"


@pytest.fixture
def srv(tmp_path):
    return Server(tmp_path)


@pytest.fixture
def open_srv(tmp_path, monkeypatch):
    monkeypatch.setenv("LISTHAVEN_OPEN_REGISTRATION", "1")
    return Server(tmp_path)


def push(client, *changes):
    r = client.post(f"{API}/sync/push", json={"changes": list(changes)})
    assert r.status_code == 200, r.text
    return r.json()["results"]


def shared(srv):
    """The admin owns list L (with a name and a task T)."""
    srv.setup_admin()
    assert [r["status"] for r in push(
        srv.web, ch("lists", L, "name", "Groceries"), ch("tasks", "T", "listId", L), ch("tasks", "T", "title", "milk")
    )] == ["accepted"] * 3
    return srv.web.get(f"{API}/me").json()["id"]


def account(srv, handle):
    """A signed-in client for a new account made through the admin invite flow; returns (client, user id)."""
    client = srv.client()
    r = srv.register(client, srv.invite()["token"], handle=handle)
    assert r.status_code == 200, r.text
    return client, r.json()["id"]


def link(srv, role="editor", registrations=None):
    body = {"role": role, **({} if registrations is None else {"registrations": registrations})}
    r = srv.web.post(f"{API}/lists/{L}/invites", json=body)
    assert r.status_code == 200, r.text
    return r.json()


def roles(client, list_id=L):
    return {m["handle"]: m["role"] for m in client.get(f"{API}/lists/{list_id}/members").json()}


def test_accepting_a_link_adds_a_member_who_can_pull_the_list(srv):
    owner = shared(srv)
    bob, bob_id = account(srv, "bob")
    assert bob.get(f"{API}/sync/pull", params={"list": L}).status_code == 403

    made = link(srv, "editor")
    assert set(made) == {"id", "token", "expiresAt"} and made["expiresAt"] == srv.clock[0] + 7 * DAY
    r = bob.post(f"{API}/list-invites/{made['token']}/accept")
    assert (r.status_code, r.json()) == (200, {"listId": L, "role": "editor"})

    assert srv.web.get(f"{API}/lists/{L}/members").json() == [
        {"userId": owner, "handle": "admin", "displayName": "The Admin", "avatar": {"color": "red", "letters": None, "image": None}, "role": "owner"},
        {"userId": bob_id, "handle": "bob", "displayName": "Bob", "avatar": {"color": "orange", "letters": None, "image": None}, "role": "editor"},
    ]
    assert bob.get(f"{API}/sync/pull", params={"list": L}).status_code == 200


def test_viewer_cannot_push_task_changes(srv):
    shared(srv)
    bob, _ = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv, 'viewer')['token']}/accept")
    assert push(bob, ch("tasks", "T", "title", "beer", H2)) == [{"status": "rejected", "reason": "forbidden"}]


def test_accepting_keeps_the_higher_role(srv):
    shared(srv)
    bob, _ = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv, 'viewer')['token']}/accept")
    r = bob.post(f"{API}/list-invites/{link(srv, 'editor')['token']}/accept")
    assert r.json()["role"] == "editor"
    r = bob.post(f"{API}/list-invites/{link(srv, 'viewer')['token']}/accept")
    assert r.json()["role"] == "editor"
    r = srv.web.post(f"{API}/list-invites/{link(srv, 'viewer')['token']}/accept")
    assert r.json()["role"] == "owner"


def test_accept_needs_a_session(srv):
    shared(srv)
    assert srv.client().post(f"{API}/list-invites/{link(srv)['token']}/accept").status_code == 401


def test_link_info_is_public(srv):
    shared(srv)
    token = link(srv, "viewer")["token"]
    r = srv.client().get(f"{API}/list-invites/{token}")
    assert r.json() == {"listName": "Groceries", "role": "viewer", "expiresAt": srv.clock[0] + 7 * DAY, "canRegister": False}


def test_link_info_without_a_list_name_is_empty(srv):
    srv.setup_admin()
    push(srv.web, ch("lists", L, "color", "red"))
    assert srv.client().get(f"{API}/list-invites/{link(srv)['token']}").json()["listName"] == ""


def test_non_owners_cannot_manage_links_or_roles(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv, 'editor')['token']}/accept")
    made = link(srv)
    assert bob.post(f"{API}/lists/{L}/invites", json={"role": "viewer"}).status_code == 403
    assert bob.get(f"{API}/lists/{L}/invites").status_code == 403
    assert bob.delete(f"{API}/lists/{L}/invites/{made['id']}").status_code == 403
    assert bob.patch(f"{API}/lists/{L}/members/{bob_id}", json={"role": "owner"}).status_code == 403
    assert bob.delete(f"{API}/lists/{L}/members/{srv.web.get(f'{API}/me').json()['id']}").status_code == 403


def test_strangers_learn_nothing_about_a_list(srv):
    shared(srv)
    carol, _ = account(srv, "carol")
    assert carol.get(f"{API}/lists/{L}/members").status_code == 403
    assert carol.get(f"{API}/lists/nope/members").status_code == 403
    assert carol.post(f"{API}/lists/{L}/invites", json={"role": "viewer"}).status_code == 403
    assert srv.client().get(f"{API}/lists/{L}/members").status_code == 401


def test_owner_changes_a_role(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv, 'viewer')['token']}/accept")
    r = srv.web.patch(f"{API}/lists/{L}/members/{bob_id}", json={"role": "editor"})
    assert (r.status_code, r.json()["role"]) == (200, "editor")
    assert roles(srv.web) == {"admin": "owner", "bob": "editor"}
    assert srv.web.patch(f"{API}/lists/{L}/members/{bob_id}", json={"role": "boss"}).status_code == 422
    assert srv.web.patch(f"{API}/lists/{L}/members/nobody", json={"role": "viewer"}).status_code == 404


def test_last_owner_cannot_leave_or_be_demoted_until_another_owner_exists(srv):
    owner = shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv, 'editor')['token']}/accept")
    assert srv.web.patch(f"{API}/lists/{L}/members/{owner}", json={"role": "editor"}).status_code == 409
    assert srv.web.delete(f"{API}/lists/{L}/members/{owner}").status_code == 409
    assert roles(srv.web)["admin"] == "owner"

    assert srv.web.patch(f"{API}/lists/{L}/members/{bob_id}", json={"role": "owner"}).status_code == 200
    assert srv.web.patch(f"{API}/lists/{L}/members/{owner}", json={"role": "editor"}).status_code == 200
    assert bob.delete(f"{API}/lists/{L}/members/{bob_id}").status_code == 409  # now the last owner
    assert srv.web.delete(f"{API}/lists/{L}/members/{owner}").status_code == 204  # leaving is allowed again


def test_owner_removes_a_member(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv)['token']}/accept")
    assert srv.web.delete(f"{API}/lists/{L}/members/{bob_id}").status_code == 204
    assert roles(srv.web) == {"admin": "owner"}
    assert srv.web.delete(f"{API}/lists/{L}/members/{bob_id}").status_code == 404


def test_leaving_closes_the_list_and_syncs_a_null_role(srv):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv)['token']}/accept")
    assert bob.delete(f"{API}/lists/{L}/members/{bob_id}").status_code == 204
    assert bob.get(f"{API}/sync/pull", params={"list": L}).status_code == 403
    changes = bob.get(f"{API}/sync/pull").json()["changes"]
    role = [c for c in changes if (c["entity"], c["field"]) == ("listMembers", "role") and c["id"] == f"{L}:{bob_id}"]
    assert [c["value"] for c in role] == [None]
    assert roles(srv.web) == {"admin": "owner"}


def test_links_are_listed_without_tokens_and_can_be_revoked(srv):
    shared(srv)
    made = link(srv, "viewer", registrations=3)
    assert srv.web.get(f"{API}/lists/{L}/invites").json() == [
        {"id": made["id"], "role": "viewer", "registrationsLeft": 3, "expiresAt": made["expiresAt"]}
    ]
    assert srv.web.delete(f"{API}/lists/{L}/invites/{made['id']}").status_code == 204
    assert srv.web.get(f"{API}/lists/{L}/invites").json() == []
    assert srv.web.delete(f"{API}/lists/{L}/invites/{made['id']}").status_code == 404
    assert srv.client().get(f"{API}/list-invites/{made['token']}").status_code == 404


def test_link_body_is_validated(srv):
    shared(srv)
    for body in ({"role": "owner"}, {"role": "viewer", "registrations": 21}, {"role": "viewer", "registrations": -1}, {}):
        assert srv.web.post(f"{API}/lists/{L}/invites", json=body).status_code == 422


def test_revoked_expired_unknown_and_deleted_list_links_are_404(srv):
    shared(srv)
    bob, _ = account(srv, "bob")
    revoked, expired, deleted = link(srv), link(srv), link(srv)
    srv.web.delete(f"{API}/lists/{L}/invites/{revoked['id']}")

    def dead(token):
        return (srv.client().get(f"{API}/list-invites/{token}").status_code,
                bob.post(f"{API}/list-invites/{token}/accept").status_code)

    assert dead("unknown") == (404, 404)
    assert dead(revoked["token"]) == (404, 404)
    assert dead(expired["token"]) == (200, 200)
    srv.clock[0] += 8 * DAY
    assert dead(expired["token"]) == (404, 404)

    srv.clock[0] -= 8 * DAY
    assert push(srv.web, ch("lists", L, "deleted", True, H2)) == [{"status": "accepted", "reason": None}]
    assert dead(deleted["token"]) == (404, 404)


def test_register_is_off_by_default(srv):
    shared(srv)
    r = srv.client().post(f"{API}/list-invites/{link(srv, registrations=1)['token']}/register", json={
        "handle": "dora", "displayName": "Dora", "password": PASSWORD})
    assert r.status_code == 403


def test_register_creates_account_membership_and_session(open_srv):
    srv = open_srv
    shared(srv)
    token = link(srv, "viewer")["token"]
    assert srv.client().get(f"{API}/list-invites/{token}").json()["canRegister"] is True
    dora = srv.client()
    r = dora.post(f"{API}/list-invites/{token}/register", json={"handle": "Dora", "displayName": "Dora", "password": PASSWORD})
    assert r.status_code == 200, r.text
    assert {k: v for k, v in r.json().items() if k != "id"} == {"handle": "dora", "displayName": "Dora", "isAdmin": False, "avatar": {"color": "orange"}}
    assert "lh_session=" in r.headers["set-cookie"]
    assert dora.get(f"{API}/me").json() == r.json()
    assert roles(dora) == {"admin": "owner", "dora": "viewer"}
    # the single default slot is used up
    assert srv.client().get(f"{API}/list-invites/{token}").json()["canRegister"] is False
    again = srv.client().post(f"{API}/list-invites/{token}/register", json={
        "handle": "eve", "displayName": "Eve", "password": PASSWORD})
    assert again.status_code == 403


def test_register_allows_exactly_the_number_of_registrations(open_srv):
    srv = open_srv
    shared(srv)
    token = link(srv, "editor", registrations=3)["token"]
    codes = [
        srv.client().post(f"{API}/list-invites/{token}/register", json={
            "handle": f"user{i}", "displayName": "U", "password": PASSWORD}).status_code
        for i in range(4)
    ]
    assert codes == [200, 200, 200, 403]
    assert len(srv.web.get(f"{API}/lists/{L}/members").json()) == 4


def test_register_with_zero_registrations_is_403(open_srv):
    shared(open_srv)
    r = open_srv.client().post(f"{API}/list-invites/{link(open_srv, registrations=0)['token']}/register", json={
        "handle": "dora", "displayName": "Dora", "password": PASSWORD})
    assert r.status_code == 403


def test_failed_registration_does_not_use_up_a_slot(open_srv):
    srv = open_srv
    shared(srv)
    token = link(srv)["token"]
    taken = srv.client().post(f"{API}/list-invites/{token}/register", json={
        "handle": "admin", "displayName": "X", "password": PASSWORD})
    assert taken.status_code == 409
    assert srv.web.get(f"{API}/lists/{L}/invites").json()[0]["registrationsLeft"] == 1
    bad = srv.client().post(f"{API}/list-invites/{token}/register", json={
        "handle": "ok", "displayName": "X", "password": "short"})
    assert bad.status_code == 422
    ok = srv.client().post(f"{API}/list-invites/{token}/register", json={
        "handle": "dora", "displayName": "Dora", "password": PASSWORD})
    assert ok.status_code == 200


def test_register_with_a_dead_link_is_404(open_srv):
    shared(open_srv)
    r = open_srv.client().post(f"{API}/list-invites/unknown/register", json={
        "handle": "dora", "displayName": "Dora", "password": PASSWORD})
    assert r.status_code == 404


def test_wrong_tokens_are_rate_limited_on_accept_and_register(open_srv):
    srv = open_srv
    shared(srv)
    bob, _ = account(srv, "bob")
    body = {"handle": "dora", "displayName": "Dora", "password": PASSWORD}
    assert [bob.post(f"{API}/list-invites/bad/accept").status_code for _ in range(5)] == [404] * 5
    assert bob.post(f"{API}/list-invites/bad/accept").status_code == 429
    assert srv.client().post(f"{API}/list-invites/bad/register", json=body).status_code == 429


def test_setup_status_shows_open_registration(open_srv):
    assert open_srv.web.get(f"{API}/auth/setup").json()["openRegistration"] is True


@pytest.mark.parametrize("remove", [True, False])
def test_who_lost_access_or_rights_does_not_get_them_back_with_an_old_link(srv, remove):
    shared(srv)
    bob, bob_id = account(srv, "bob")
    token = link(srv, "editor")["token"]
    bob.post(f"{API}/list-invites/{token}/accept")
    member = f"{API}/lists/{L}/members/{bob_id}"
    r = srv.web.delete(member) if remove else srv.web.patch(member, json={"role": "viewer"})
    assert r.status_code < 300, r.text
    assert bob.post(f"{API}/list-invites/{token}/accept").status_code == 404
    assert roles(srv.web).get("bob") == (None if remove else "viewer")
