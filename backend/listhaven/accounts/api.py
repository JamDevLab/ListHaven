import logging
import secrets
import sqlite3
from collections.abc import Iterator
from typing import Annotated

from fastapi import APIRouter, Cookie, Depends, Header, HTTPException, Request, Response
from pydantic import BaseModel, BeforeValidator, StringConstraints

from listhaven.accounts import store
from listhaven.accounts import tokens
from listhaven.accounts.avatar import Avatar, read_avatar, save_avatar
from listhaven.auth import COOKIE, current_user, session_only_user, session_token
from listhaven.deps import get_db, get_now

log = logging.getLogger("listhaven")

# Handles are case-insensitive: lowercase first, then check the pattern.
Handle = Annotated[
    str,
    BeforeValidator(lambda v: v.lower() if isinstance(v, str) else v),
    StringConstraints(pattern=r"^[a-z0-9_.-]{3,32}$"),
]
DisplayName = Annotated[str, StringConstraints(min_length=1, max_length=64)]
NewPassword = Annotated[str, StringConstraints(min_length=8, max_length=1024)]


class SetupBody(BaseModel):
    code: str
    handle: Handle
    displayName: DisplayName
    password: NewPassword


class LoginBody(BaseModel):
    handle: str
    password: Annotated[str, StringConstraints(max_length=1024)]


class RegisterBody(BaseModel):
    token: str
    handle: Handle
    displayName: DisplayName
    password: NewPassword


class OidcLink(BaseModel):
    linked: bool
    hasPassword: bool


class Me(BaseModel):
    id: str
    handle: str
    displayName: str
    isAdmin: bool
    avatar: Avatar | None = None
    oidc: OidcLink | None = None  # only on a server with a provider


class SignedIn(Me):
    token: str | None = None  # only for apps that ask with X-ListHaven-Token: 1


class InviteInfo(BaseModel):
    expiresAt: int


class NewInvite(InviteInfo):
    token: str


router = APIRouter()


def announce_setup_code(code: str) -> None:
    # A logging handler may not be configured (uvicorn only configures its own loggers); the stdlib
    # "last resort" handler still prints warnings to stderr, so use that level to make sure it shows up.
    log.warning("\n%s\n  ListHaven setup code: %s\n  Open the app and create the first account.\n%s", "=" * 50, code, "=" * 50)


def _fail(request: Request, status: int, detail: str) -> HTTPException:
    request.state.failed_attempt = True  # `limited` keeps it counted
    return HTTPException(status, detail)


def _ip(request: Request) -> str:
    return request.client.host if request.client else "unknown"


def limited(request: Request, now: int = Depends(get_now)) -> Iterator[None]:
    limiter, ip = request.app.state.limiter, _ip(request)
    if not limiter.attempt(ip, now):
        raise HTTPException(429, "too many failed attempts, try again later")
    try:
        yield
    finally:
        if not getattr(request.state, "failed_attempt", False):
            limiter.take_back(ip, now)


def _sign_in(request: Request, response: Response, db: sqlite3.Connection, user_id: str, now: int) -> SignedIn:
    token = store.create_session(db, user_id, now, request.headers.get("user-agent"))
    if token is None:
        raise HTTPException(403, "account locked")
    response.set_cookie(
        COOKIE, token, max_age=store.SESSION_MS // 1000, httponly=True, secure=True, samesite="lax", path="/api"
    )
    wants_token = request.headers.get("x-listhaven-token") == "1"
    return SignedIn(**_me(request, db, user_id).model_dump(), token=token if wants_token else None)


def _me(request: Request, db: sqlite3.Connection, user_id: str) -> Me:
    u = store.get_user(db, user_id)
    oidc = OidcLink(linked=store.has_identity(db, user_id), hasPassword=bool(u["password_hash"])) if request.app.state.oidc else None
    return Me(oidc=oidc, id=u["id"], handle=u["handle"], displayName=u["display_name"], isAdmin=bool(u["is_admin"]), avatar=read_avatar(u["avatar"]))


class SetupStatus(BaseModel):
    needed: bool
    requireLogin: bool
    openRegistration: bool
    oidc: str | None  # name of the provider, for the button


@router.get("/auth/setup")
def setup_status(request: Request) -> SetupStatus:
    """Lets the app offer the setup form only while the server has no account, and says whether use without one is allowed."""
    return SetupStatus(
        needed=request.app.state.setup_code is not None,
        requireLogin=request.app.state.require_login,
        openRegistration=request.app.state.open_registration,
        oidc=request.app.state.oidc and request.app.state.oidc.name,
    )


@router.post("/auth/setup", dependencies=[Depends(limited)], response_model_exclude_none=True)
def setup(
    body: SetupBody, request: Request, response: Response,
    db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> SignedIn:
    code = request.app.state.setup_code
    if code is None:
        raise HTTPException(409, "already set up")
    if not secrets.compare_digest(body.code.encode(), code.encode()):
        raise _fail(request, 403, "wrong setup code")
    try:
        user_id = store.create_first_admin(db, body.handle, body.displayName, body.password, now)
    except sqlite3.IntegrityError:  # a leftover pre-account row cannot hold this handle, but be safe
        raise HTTPException(409, "handle taken")
    request.app.state.setup_code = None
    if user_id is None:
        raise HTTPException(409, "already set up")
    return _sign_in(request, response, db, user_id, now)


@router.post("/auth/login", dependencies=[Depends(limited)], response_model_exclude_none=True)
def login(
    body: LoginBody, request: Request, response: Response,
    db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> SignedIn:
    user_id = store.check_password(db, body.handle.lower(), body.password)
    if user_id is None:
        raise _fail(request, 401, "invalid handle or password")
    return _sign_in(request, response, db, user_id, now)


@router.post("/auth/logout", status_code=204)
def logout(
    response: Response, lh_session: str | None = Cookie(None), authorization: str | None = Header(None),
    db: sqlite3.Connection = Depends(get_db),
):
    if token := session_token(lh_session, authorization):
        store.delete_session(db, token)
    response.delete_cookie(COOKIE, path="/api", httponly=True, secure=True, samesite="lax")


@router.get("/auth/invites/{token}")
def invite_status(token: str, db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)) -> InviteInfo:
    expires_at = store.invite_expiry(db, token, now)
    if expires_at is None:
        raise HTTPException(404, "invite not found")
    return InviteInfo(expiresAt=expires_at)


@router.post("/auth/register", dependencies=[Depends(limited)], response_model_exclude_none=True)
def register(
    body: RegisterBody, request: Request, response: Response,
    db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> SignedIn:
    try:
        user_id = store.register_with_invite(db, body.token, body.handle, body.displayName, body.password, now)
    except sqlite3.IntegrityError:
        raise HTTPException(409, "handle taken")
    if user_id is None:
        raise _fail(request, 404, "invite not found")
    return _sign_in(request, response, db, user_id, now)


class ResetInfo(BaseModel):
    handle: str
    expiresAt: int


class ResetBody(BaseModel):
    token: str
    password: NewPassword


@router.get("/auth/password-resets/{token}")
def reset_status(token: str, db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)) -> ResetInfo:
    row = store.reset_info(db, token, now)
    if row is None:
        raise HTTPException(404, "reset link not found")
    return ResetInfo(handle=row["handle"], expiresAt=row["expires_at"])


@router.post("/auth/password-reset", status_code=204, dependencies=[Depends(limited)])
def reset_password(body: ResetBody, request: Request, db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)):
    """Signs the account out everywhere, and does not sign in here: the link may be opened in another browser than the app."""
    if not store.use_reset(db, body.token, body.password, now):
        raise _fail(request, 404, "reset link not found")
    return Response(status_code=204)


@router.get("/me", response_model_exclude_none=True)
def me(request: Request, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)) -> Me:
    return _me(request, db, user)


@router.put("/me/avatar", status_code=204)
def change_avatar(body: Avatar, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    save_avatar(db, user, body)
    return Response(status_code=204)


class PasswordChange(BaseModel):
    currentPassword: Annotated[str, StringConstraints(max_length=1024)]
    newPassword: NewPassword


@router.post("/me/password", status_code=204, dependencies=[Depends(limited)])
def change_password(
    body: PasswordChange, request: Request, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db),
    now: int = Depends(get_now), lh_session: str | None = Cookie(None), authorization: str | None = Header(None),
):
    """Signs out every other device; this one stays signed in. API tokens stay valid."""
    if store.check_password(db, store.get_user(db, user)["handle"], body.currentPassword) != user:
        raise _fail(request, 403, "wrong password")  # not 401: the app reads that as "signed out"
    store.set_password(db, user, body.newPassword, session_token(lh_session, authorization))
    return Response(status_code=204)


class SessionInfo(BaseModel):
    id: str
    device: str | None  # user agent
    name: str | None  # given by the user
    createdAt: int
    lastUsedAt: int
    current: bool


@router.get("/me/sessions")
def list_sessions(
    user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
    lh_session: str | None = Cookie(None), authorization: str | None = Header(None),
) -> list[SessionInfo]:
    mine = store.sha256(session_token(lh_session, authorization) or "")
    return [
        SessionInfo(id=r["id"], device=r["device"], name=r["name"], createdAt=r["created_at"], lastUsedAt=r["last_used"], current=r["token_hash"] == mine)
        for r in store.list_sessions(db, user, now)
    ]


class SessionName(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, max_length=64)]  # empty: back to the user agent


@router.patch("/me/sessions/{session_id}", status_code=204)
def rename_session(session_id: str, body: SessionName, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    if not store.rename_session(db, user, session_id, body.name or None):
        raise HTTPException(404, "session not found")
    return Response(status_code=204)


@router.delete("/me/sessions/{session_id}", status_code=204)
def delete_session(session_id: str, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    if not store.delete_session_by_id(db, user, session_id):
        raise HTTPException(404, "session not found")
    return Response(status_code=204)


class NewToken(BaseModel):
    name: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]
    readOnly: bool = False


class TokenInfo(BaseModel):
    id: str
    name: str
    readOnly: bool
    createdAt: int
    lastUsedAt: int | None


class CreatedToken(TokenInfo):
    token: str  # shown once


def _token_info(row: sqlite3.Row) -> TokenInfo:
    return TokenInfo(id=row["id"], name=row["name"], readOnly=bool(row["read_only"]), createdAt=row["created_at"], lastUsedAt=row["last_used"])


@router.post("/me/tokens")
def create_token(
    body: NewToken, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> CreatedToken:
    id_, token = tokens.create_token(db, user, body.name, body.readOnly, now)
    return CreatedToken(id=id_, name=body.name, readOnly=body.readOnly, createdAt=now, lastUsedAt=None, token=token)


@router.get("/me/tokens")
def list_tokens(user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)) -> list[TokenInfo]:
    return [_token_info(r) for r in tokens.list_tokens(db, user)]


@router.delete("/me/tokens/{token_id}", status_code=204)
def delete_token(token_id: str, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    if not tokens.delete_token(db, user, token_id):
        raise HTTPException(404, "token not found")
    return Response(status_code=204)
