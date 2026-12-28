"""Sign in through an OpenID Connect provider, and link or unlink one's account.

The provider sends the person back to `callback`, which changes nothing: it hands a one-time code to the app that began, and
only `finish`, with the verifier that app kept, signs in or links. So a link sent to someone else gives neither side anything.
"""

import html
import re
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response
from fastapi.responses import HTMLResponse, RedirectResponse
from pydantic import BaseModel, StringConstraints

from listhaven.accounts import store
from listhaven.accounts.api import SignedIn, _fail, _me, _sign_in, limited
from listhaven.accounts.oidc import Oidc, ProviderError, log
from listhaven.auth import current_user, session_only_user
from listhaven.deps import get_db, get_now

APP_SCHEME = "de.jamdevlab.listhaven"
router = APIRouter()


def provider(request: Request) -> Oidc:
    if request.app.state.oidc is None:
        raise HTTPException(404, "not set up")
    return request.app.state.oidc


class Begin(BaseModel):
    challenge: Annotated[str, StringConstraints(pattern=r"^[0-9a-f]{64}$")]  # SHA-256 of the verifier


class BeginSignIn(Begin):
    invite: Annotated[str, StringConstraints(max_length=100)] | None = None


class BeginLink(Begin):
    password: Annotated[str, StringConstraints(max_length=1024)]


class Password(BaseModel):
    password: Annotated[str, StringConstraints(max_length=1024)]


class GoTo(BaseModel):
    url: str


class Finish(BaseModel):
    code: Annotated[str, StringConstraints(max_length=100)]
    verifier: Annotated[str, StringConstraints(max_length=200)]


def _begin(oidc: Oidc, request: Request, challenge: str, now: int, **purpose: str | None) -> GoTo:
    try:
        return GoTo(url=oidc.begin(challenge, request.headers.get("x-listhaven-token") == "1", now, **purpose))
    except ProviderError as e:
        log.warning("OpenID Connect: %s", e)
        raise HTTPException(409, "the provider does not answer") from None


def _confirm(request: Request, db: sqlite3.Connection, user: str, password: str) -> None:
    """Whoever only got hold of a session must not leave a door open for later."""
    if store.check_password(db, store.get_user(db, user)["handle"], password) != user:
        raise _fail(request, 403, "wrong password")


@router.post("/auth/oidc/start")
def start(body: BeginSignIn, request: Request, oidc: Oidc = Depends(provider), now: int = Depends(get_now)) -> GoTo:
    return _begin(oidc, request, body.challenge, now, invite=body.invite)


@router.post("/me/oidc", dependencies=[Depends(limited)])
def start_link(
    body: BeginLink, request: Request, oidc: Oidc = Depends(provider), user: str = Depends(session_only_user),
    db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> GoTo:
    _confirm(request, db, user, body.password)
    return _begin(oidc, request, body.challenge, now, link_user=user)


@router.post("/me/oidc/unlink", status_code=204, dependencies=[Depends(limited)])
def unlink(body: Password, request: Request, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    """Needs the password, so an account without one cannot lose its only way in."""
    _confirm(request, db, user, body.password)
    db.execute("DELETE FROM identities WHERE user_id = ?", (user,))
    return Response(status_code=204)


PAGE = """<!doctype html><html lang="{lang}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>ListHaven</title><style>:root{{color-scheme:light dark}}body{{font:16px system-ui;display:grid;place-content:center;min-height:90vh;text-align:center;gap:16px}}
a{{padding:14px 22px;border-radius:24px;background:#2f6fed;color:#fff;text-decoration:none}}</style><p>{text}</p><a href="{url}">{button}</a></html>"""


@router.get("/auth/oidc/callback")
def callback(
    request: Request, state: str = "", code: str | None = None, oidc: Oidc = Depends(provider), now: int = Depends(get_now)
) -> Response:
    app_code, app = oidc.returned(state, code, now)
    headers = {"Cache-Control": "no-store", "Referrer-Policy": "no-referrer"}
    if not app:
        return RedirectResponse(f"/#/oidc/{app_code or 'failed'}", 303, headers)
    # A tap, not a redirect: browsers open an app only after one, and nobody is signed in to an app without noticing.
    german = request.headers.get("accept-language", "").lower().startswith("de")
    text, button = ("Weiter geht es in der App.", "ListHaven öffnen") if german else ("Continue in the app.", "Open ListHaven")
    headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'"
    url = html.escape(f"{APP_SCHEME}://oidc/{app_code or 'failed'}")
    return HTMLResponse(PAGE.format(lang="de" if german else "en", text=text, button=button, url=url), headers=headers)


def _names(claims: dict) -> tuple[str, str]:
    """A handle and a display name for a new account, from what the provider tells."""
    login = str(claims.get("preferred_username") or claims.get("name") or "").split("@")[0].lower()
    handle = re.sub(r"[^a-z0-9_.-]+", "-", login).strip("-")[:28]
    return (handle if len(handle) >= 3 else "user"), str(claims.get("name") or login or "User").strip()[:64] or "User"


@router.post("/auth/oidc/finish", dependencies=[Depends(limited)], response_model_exclude_none=True)
def finish(
    body: Finish, request: Request, response: Response, oidc: Oidc = Depends(provider), db: sqlite3.Connection = Depends(get_db),
    now: int = Depends(get_now), lh_session: str | None = Cookie(None), authorization: str | None = Header(None),
) -> SignedIn:
    flow = oidc.finish(body.code, body.verifier, now)
    if flow is None:
        raise _fail(request, 404, "unknown or expired")
    who = (oidc.issuer, flow.claims["sub"])
    if flow.link_user:
        if session_only_user(request, current_user(request, lh_session, authorization, db, now)) != flow.link_user:
            raise HTTPException(403, "another account is signed in")
        if not store.link_identity(db, flow.link_user, *who, now):
            raise HTTPException(409, "already linked")
        return SignedIn(**_me(request, db, flow.link_user).model_dump())
    user = store.identity_user(db, *who)
    # Not while the setup is open: the first account must be the main admin's.
    if user is None and request.app.state.setup_code is None and (flow.invite or oidc.auto_create):
        user = store.register_identity(db, *who, *_names(flow.claims), flow.invite, now)
    if user is None:
        raise HTTPException(409, "not linked to an account")  # 403: the account is locked
    return _sign_in(request, response, db, user, now)
