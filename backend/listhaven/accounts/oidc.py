"""The OpenID Connect side of signing in: authorization code flow with PKCE. No accounts here, see oidc_api.py.

The ID token comes straight from the provider's token endpoint over TLS, which OpenID Connect Core 3.1.3.7 accepts in place
of checking its signature. So every address must be https (docs/adr/0007).
"""

import base64
import hashlib
import http.client
import json
import logging
import os
import secrets
import threading
import urllib.error
import urllib.parse
from collections.abc import Callable
from dataclasses import dataclass, field

from listhaven.outgoing import fetch_json

log = logging.getLogger("listhaven")

FLOW_MS = 10 * 60 * 1000
METADATA_MS = 3600 * 1000
RETRY_MS = 30 * 1000
MAX_FLOWS = 1000
LEEWAY_S = 120


class ProviderError(Exception):
    """The provider cannot be reached or its answer is not acceptable; the text is for the server's log."""


@dataclass
class Flow:
    """One attempt to sign in or link. Only the app that began it knows the verifier for `challenge`."""

    challenge: str
    app: bool
    expires_at: int
    link_user: str | None = None
    invite: str | None = None
    nonce: str = field(default_factory=lambda: secrets.token_urlsafe(32))
    pkce: str = field(default_factory=lambda: secrets.token_urlsafe(48))
    claims: dict | None = None  # set once the provider confirmed the person


def _secure(url: object) -> bool:
    if not isinstance(url, str):
        return False
    parts = urllib.parse.urlsplit(url)
    return parts.scheme == "https" and bool(parts.hostname) or parts.scheme == "http" and parts.hostname in ("127.0.0.1", "localhost")


def check_claims(token: object, issuer: str, client_id: str, nonce: str, now_ms: int) -> dict:
    """The claims of an ID token fresh from the token endpoint."""
    try:
        body = token.split(".")[1]
        claims = json.loads(base64.urlsafe_b64decode(body + "=" * (-len(body) % 4)))
        aud = claims["aud"] if isinstance(claims["aud"], list) else [claims["aud"]]
        ok = (
            claims["iss"] == issuer
            and client_id in aud
            and claims.get("azp", client_id) == client_id
            and (len(aud) == 1 or "azp" in claims)
            and claims["exp"] + LEEWAY_S > now_ms / 1000
            and secrets.compare_digest(claims["nonce"].encode(), nonce.encode())
            and isinstance(claims["sub"], str)
            and 0 < len(claims["sub"]) <= 255
        )
    except (AttributeError, IndexError, KeyError, TypeError, ValueError):
        raise ProviderError("the ID token is not readable") from None
    if not ok:
        raise ProviderError("the ID token is not meant for this sign-in")
    return claims


class Oidc:
    # shortcut: flows are in memory and per process, like the rate limiter; a restart only ends sign-ins that are under way.
    def __init__(self, issuer: str, client_id: str, client_secret: str, name: str, public_url: str, auto_create: bool) -> None:
        self.issuer, self.client_id, self.client_secret = issuer, client_id, client_secret
        self.name, self.auto_create = name, auto_create
        self.redirect_uri = public_url.rstrip("/") + "/api/v1/auth/oidc/callback"
        self.fetch: Callable[[str, dict[str, str], dict[str, str] | None], object] = fetch_json  # tests replace it
        self.flows: dict[str, Flow] = {}  # by state, later by the code for the app
        self.lock = threading.Lock()
        self.metadata_lock = threading.Lock()
        self.metadata: dict | None = None
        self.ask_again_at = 0

    def _provider(self, now: int) -> dict:
        with self.metadata_lock:  # one request at a time, however many people sign in
            if now >= self.ask_again_at:
                self.metadata, self.ask_again_at = None, now + RETRY_MS
                found = self._ask(self.issuer.rstrip("/") + "/.well-known/openid-configuration")
                if found.get("issuer") != self.issuer:
                    raise ProviderError(f"the provider calls itself {found.get('issuer')!r}; LISTHAVEN_OIDC_ISSUER must be exactly that")
                if not all(_secure(found.get(k)) for k in ("authorization_endpoint", "token_endpoint")):
                    raise ProviderError("the provider names an address without https")
                self.metadata, self.ask_again_at = found, now + METADATA_MS
            if self.metadata is None:
                raise ProviderError("the provider did not answer a moment ago")
            return self.metadata

    def _ask(self, url: str, headers: dict[str, str] | None = None, form: dict[str, str] | None = None) -> dict:
        try:
            answer = self.fetch(url, headers or {}, form)
        except urllib.error.HTTPError as e:
            raise ProviderError(f"{url} answered {e.code}: {e.read(300)!r}") from None  # says "invalid_client" and the like
        except (OSError, ValueError, http.client.HTTPException) as e:
            raise ProviderError(f"{url}: {e}") from None
        if not isinstance(answer, dict):
            raise ProviderError(f"{url} did not answer with a JSON object")
        return answer

    def _keep(self, flow: Flow, now: int) -> str:
        key = secrets.token_urlsafe(32)
        with self.lock:
            self.flows = {k: f for k, f in self.flows.items() if f.expires_at > now}
            while len(self.flows) >= MAX_FLOWS:
                del self.flows[next(iter(self.flows))]
            self.flows[key] = flow
        return key

    def _take(self, key: str, now: int) -> Flow | None:
        with self.lock:
            flow = self.flows.pop(key, None)
        return flow if flow and flow.expires_at > now else None

    def begin(self, challenge: str, app: bool, now: int, link_user: str | None = None, invite: str | None = None) -> str:
        """The provider's address to open."""
        endpoint = self._provider(now)["authorization_endpoint"]
        flow = Flow(challenge, app, now + FLOW_MS, link_user, invite)
        query = urllib.parse.urlencode({
            "response_type": "code", "client_id": self.client_id, "redirect_uri": self.redirect_uri, "scope": "openid profile",
            "state": self._keep(flow, now), "nonce": flow.nonce, "code_challenge_method": "S256",
            "code_challenge": base64.urlsafe_b64encode(hashlib.sha256(flow.pkce.encode()).digest()).rstrip(b"=").decode(),
        })
        return endpoint + ("&" if "?" in endpoint else "?") + query

    def returned(self, state: str, code: str | None, now: int) -> tuple[str | None, bool]:
        """The person is back from the provider: a one-time code for the app that began (None: it failed), and whether that is the Android app."""
        flow = self._take(state, now)
        if flow is None or flow.claims is not None:
            return None, False
        if not code:  # refused or cancelled over there
            return None, flow.app
        try:
            flow.claims = self._exchange(flow, code, now)
        except ProviderError as e:
            log.warning("OpenID Connect sign-in failed: %s", e)
            return None, flow.app
        return self._keep(flow, now), flow.app

    def _exchange(self, flow: Flow, code: str, now: int) -> dict:
        provider = self._provider(now)
        form = {"grant_type": "authorization_code", "code": code, "redirect_uri": self.redirect_uri, "code_verifier": flow.pkce}
        headers = {}
        if "client_secret_basic" in provider.get("token_endpoint_auth_methods_supported", ["client_secret_basic"]):
            pair = f"{urllib.parse.quote_plus(self.client_id)}:{urllib.parse.quote_plus(self.client_secret)}"
            headers["Authorization"] = "Basic " + base64.b64encode(pair.encode()).decode()
        else:
            form |= {"client_id": self.client_id, "client_secret": self.client_secret}
        tokens = self._ask(provider["token_endpoint"], headers, form)
        claims = check_claims(tokens.get("id_token"), self.issuer, self.client_id, flow.nonce, now)
        if "preferred_username" not in claims and _secure(provider.get("userinfo_endpoint")) and tokens.get("access_token"):
            # Some providers give names only here. They are only a suggestion for a new account, so failing is no harm.
            try:
                more = self._ask(provider["userinfo_endpoint"], {"Authorization": f"Bearer {tokens['access_token']}"})
                if more.get("sub") == claims["sub"]:
                    claims = more | claims
            except ProviderError as e:
                log.warning("OpenID Connect: no names from the provider: %s", e)
        return claims

    def finish(self, code: str, verifier: str, now: int) -> Flow | None:
        flow = self._take(code, now)
        if flow is None or flow.claims is None:
            return None
        return flow if secrets.compare_digest(hashlib.sha256(verifier.encode()).hexdigest(), flow.challenge) else None


def from_env() -> Oidc | None:
    env = {k: os.environ.get(f"LISTHAVEN_{k}", "").strip() for k in ("OIDC_ISSUER", "OIDC_CLIENT_ID", "OIDC_CLIENT_SECRET", "PUBLIC_URL")}
    if not env["OIDC_ISSUER"]:
        return None
    if missing := [f"LISTHAVEN_{k}" for k, v in env.items() if not v]:
        raise SystemExit(f"LISTHAVEN_OIDC_ISSUER also needs {', '.join(missing)}")
    if not _secure(env["OIDC_ISSUER"]):
        raise SystemExit("LISTHAVEN_OIDC_ISSUER must be an https address")
    return Oidc(
        env["OIDC_ISSUER"], env["OIDC_CLIENT_ID"], env["OIDC_CLIENT_SECRET"],
        os.environ.get("LISTHAVEN_OIDC_NAME", "").strip()[:40] or "OpenID Connect", env["PUBLIC_URL"],
        os.environ.get("LISTHAVEN_OIDC_AUTO_CREATE", "").strip().lower() in ("1", "true", "yes"),
    )
