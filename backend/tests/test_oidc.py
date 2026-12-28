"""Signing in through an OpenID Connect provider, with a provider made of a few lines."""

import base64
import hashlib
import json
from urllib.parse import parse_qs, urlsplit

import pytest

from listhaven.accounts.oidc import FLOW_MS, MAX_FLOWS, Oidc, ProviderError, check_claims, from_env
from test_accounts import API, PASSWORD, START, Server

ISSUER = "https://id.example.org"
VERIFIER = "v" * 43
CHALLENGE = hashlib.sha256(VERIFIER.encode()).hexdigest()


def id_token(claims):
    return "e30." + base64.urlsafe_b64encode(json.dumps(claims).encode()).rstrip(b"=").decode() + ".sig"


class Provider(Server):
    """A server whose provider confirms whatever `person` says."""

    def __init__(self, tmp_path, auto_create=False):
        super().__init__(tmp_path)
        self.oidc = self.app.state.oidc = Oidc(ISSUER, "lists", "s3cret", "Home ID", "https://lists.example.org/", auto_create)
        self.oidc.fetch = self.answer
        self.person = {"sub": "p1", "preferred_username": "Eva.M@example.org", "name": "Eva M"}
        self.asked = []
        self.nonce = self.pkce = None
        self.metadata = {"issuer": ISSUER, "authorization_endpoint": f"{ISSUER}/auth", "token_endpoint": f"{ISSUER}/token", "userinfo_endpoint": f"{ISSUER}/me"}
        self.setup_admin()

    def answer(self, url, headers, form):
        self.asked.append(url)
        if url.endswith("openid-configuration"):
            return self.metadata
        if url.endswith("/me"):
            return {"sub": "p1", "preferred_username": "from-userinfo"}
        assert base64.urlsafe_b64encode(hashlib.sha256(form["code_verifier"].encode()).digest()).rstrip(b"=").decode() == self.pkce
        assert headers["Authorization"].startswith("Basic ") and form["code"] == "c1"
        return {"access_token": "a", "id_token": id_token({"iss": ISSUER, "aud": "lists", "exp": self.clock[0] / 1000 + 60, "nonce": self.nonce} | self.person)}

    def begin(self, client, path="/auth/oidc/start", **body):
        """Starts and signs in over there; the answer of the callback."""
        r = client.post(f"{API}{path}", json={"challenge": CHALLENGE} | body)
        assert r.status_code == 200, r.text
        sent = {k: v[0] for k, v in parse_qs(urlsplit(r.json()["url"]).query).items()}
        self.nonce, self.pkce, self.state = sent["nonce"], sent["code_challenge"], sent["state"]
        assert sent["redirect_uri"] == "https://lists.example.org/api/v1/auth/oidc/callback"
        return self.client().get(f"{API}/auth/oidc/callback", params={"state": self.state, "code": "c1"}, follow_redirects=False)

    def finish(self, client, back, verifier=VERIFIER):
        return client.post(f"{API}/auth/oidc/finish", json={"code": back.headers["location"].split("/")[-1], "verifier": verifier})

    def go(self, client, path="/auth/oidc/start", **body):
        return self.finish(client, self.begin(client, path, **body))


@pytest.fixture
def srv(tmp_path):
    return Provider(tmp_path)


def test_only_a_linked_person_gets_in(srv):
    assert srv.web.get(f"{API}/auth/setup").json()["oidc"] == "Home ID"
    assert srv.go(srv.client()).status_code == 409
    assert srv.web.post(f"{API}/me/oidc", json={"challenge": CHALLENGE, "password": "wrong"}).status_code == 403
    r = srv.go(srv.web, "/me/oidc", password=PASSWORD)
    assert r.status_code == 200 and r.json()["oidc"] == {"linked": True, "hasPassword": True}

    phone = srv.client()
    assert srv.go(phone).json()["handle"] == "admin"
    assert phone.get(f"{API}/me").status_code == 200

    assert phone.post(f"{API}/me/oidc/unlink", json={"password": "wrong"}).status_code == 403
    assert phone.post(f"{API}/me/oidc/unlink", json={"password": PASSWORD}).status_code == 204
    assert srv.go(srv.client()).status_code == 409


def test_an_invite_makes_an_account_without_a_password(srv):
    token = srv.invite()["token"]
    eva = srv.client()
    r = srv.go(eva, invite=token)
    assert {k: r.json()[k] for k in ("handle", "displayName", "isAdmin", "oidc")} == {
        "handle": "eva.m", "displayName": "Eva M", "isAdmin": False, "oidc": {"linked": True, "hasPassword": False}}
    assert eva.get(f"{API}/auth/invites/{token}").status_code == 404
    for password in ("", "eva.m"):
        assert srv.client().post(f"{API}/auth/login", json={"handle": "eva.m", "password": password}).status_code == 401
    assert eva.post(f"{API}/me/oidc/unlink", json={"password": ""}).status_code == 403  # the only way in

    srv.person = {"sub": "p2", "preferred_username": "eva.m"}
    assert srv.go(srv.client(), invite=token).status_code == 409  # used
    assert srv.go(srv.client(), invite=srv.invite()["token"]).json()["handle"] == "eva.m2"
    assert len(srv.web.get(f"{API}/admin/overview").json()["users"]) == 3


def test_locked_and_deleted_accounts(srv):
    srv.go(srv.client(), invite=srv.invite()["token"])
    body = {"handle": "eva.m", "password": PASSWORD}
    assert srv.web.post(f"{API}/admin/accounts/lock", json=body).status_code == 204
    assert srv.go(srv.client()).status_code == 403
    assert srv.web.post(f"{API}/admin/accounts/delete", json=body).status_code == 204
    assert srv.go(srv.client()).status_code == 409


def test_automatic_accounts_only_after_the_setup(tmp_path):
    srv = Provider(tmp_path, auto_create=True)
    srv.app.state.setup_code = "open"
    assert srv.go(srv.client()).status_code == 409
    srv.app.state.setup_code = None
    srv.person = {"sub": "p1"}  # names only in the userinfo
    assert srv.go(srv.client()).json()["handle"] == "from-userinfo"
    srv.person = {"sub": "p3", "name": "李"}
    assert srv.go(srv.client()).json() | {"id": 0} == {
        "id": 0, "handle": "user", "displayName": "李", "isAdmin": False, "avatar": {"color": "yellow"}, "oidc": {"linked": True, "hasPassword": False}}


def test_a_code_needs_the_app_that_began_and_works_once(srv):
    srv.go(srv.web, "/me/oidc", password=PASSWORD)
    other = srv.client()
    back = srv.begin(other)
    assert srv.finish(srv.client(), back, "w" * 43).status_code == 404
    assert srv.finish(other, back).status_code == 404  # used up by the wrong guess
    back = srv.begin(other)
    assert srv.finish(other, back).status_code == 200
    assert srv.finish(other, back).status_code == 404
    again = srv.client().get(f"{API}/auth/oidc/callback", params={"state": srv.state, "code": "c1"}, follow_redirects=False)
    assert again.headers["location"] == "/#/oidc/failed"
    back = srv.begin(other)
    srv.clock[0] += FLOW_MS
    assert srv.finish(other, back).status_code == 404


def test_the_state_is_no_code_for_the_app(srv):
    """Whoever sees the address of the provider cannot finish with what is in it."""
    r = srv.web.post(f"{API}/auth/oidc/start", json={"challenge": CHALLENGE})
    state = parse_qs(urlsplit(r.json()["url"]).query)["state"][0]
    assert srv.web.post(f"{API}/auth/oidc/finish", json={"code": state, "verifier": VERIFIER}).status_code == 404


def test_a_link_goes_only_to_the_account_that_asked(srv):
    bob = srv.client()
    srv.register(bob, srv.invite()["token"])
    assert srv.finish(bob, srv.begin(srv.web, "/me/oidc", password=PASSWORD)).status_code == 403
    assert srv.finish(srv.client(), srv.begin(srv.web, "/me/oidc", password=PASSWORD)).status_code == 401
    assert srv.go(srv.web, "/me/oidc", password=PASSWORD).status_code == 200
    assert srv.go(bob, "/me/oidc", password=PASSWORD).status_code == 409  # that person has an account


def test_an_api_token_cannot_link(srv):
    token = srv.web.post(f"{API}/me/tokens", json={"name": "script"}).json()["token"]
    r = srv.client().post(f"{API}/me/oidc", json={"challenge": CHALLENGE, "password": PASSWORD}, headers={"Authorization": f"Bearer {token}"})
    assert r.status_code == 403


def test_the_android_app_gets_a_page_with_its_own_address(srv):
    app = srv.client()
    app.headers["X-ListHaven-Token"] = "1"
    srv.go(srv.web, "/me/oidc", password=PASSWORD)
    page = srv.begin(app)
    code = page.text.split("de.jamdevlab.listhaven://oidc/")[1].split('"')[0]
    r = app.post(f"{API}/auth/oidc/finish", json={"code": code, "verifier": VERIFIER})
    assert r.status_code == 200 and r.json()["token"]


@pytest.mark.parametrize("wrong", [
    {"iss": "https://evil.example.org"}, {"aud": "other"}, {"aud": ["lists", "other"]}, {"azp": "other"}, {"nonce": "x"}, {"nonce": None},
    {"exp": START / 1000 - 200}, {"exp": "never"}, {"sub": ""}, {"sub": 5},
])
def test_id_tokens_for_someone_else_are_refused(wrong):
    good = {"iss": ISSUER, "aud": "lists", "exp": START / 1000 + 60, "nonce": "n", "sub": "p1"}
    assert check_claims(id_token(good), ISSUER, "lists", "n", START)["sub"] == "p1"
    with pytest.raises(ProviderError):
        check_claims(id_token(good | wrong), ISSUER, "lists", "n", START)


@pytest.mark.parametrize("token", [None, "", "a.b", "a.!!.c", id_token([1])])
def test_broken_id_tokens(token):
    with pytest.raises(ProviderError):
        check_claims(token, ISSUER, "lists", "n", START)


def test_a_provider_that_fails_is_not_asked_all_the_time(srv):
    srv.metadata = {"issuer": "https://other.example.org"}
    for _ in range(3):
        assert srv.web.post(f"{API}/auth/oidc/start", json={"challenge": CHALLENGE}).status_code == 409
    assert len(srv.asked) == 1
    srv.metadata = {"issuer": ISSUER, "authorization_endpoint": "http://id.example.org/auth", "token_endpoint": f"{ISSUER}/token"}
    srv.clock[0] += 60_000
    assert srv.web.post(f"{API}/auth/oidc/start", json={"challenge": CHALLENGE}).status_code == 409


def test_attempts_do_not_pile_up(srv):
    for _ in range(MAX_FLOWS + 5):
        srv.oidc.begin(CHALLENGE, False, START)
    assert len(srv.oidc.flows) == MAX_FLOWS


def test_without_a_provider(tmp_path, monkeypatch):
    srv = Server(tmp_path)
    assert srv.web.get(f"{API}/auth/setup").json()["oidc"] is None
    assert srv.web.post(f"{API}/auth/oidc/start", json={"challenge": CHALLENGE}).status_code == 404
    monkeypatch.setenv("LISTHAVEN_OIDC_ISSUER", ISSUER)
    with pytest.raises(SystemExit, match="LISTHAVEN_OIDC_CLIENT_ID, LISTHAVEN_OIDC_CLIENT_SECRET, LISTHAVEN_PUBLIC_URL"):
        from_env()
