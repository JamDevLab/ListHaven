"""The current user, read from the session cookie or an Authorization: Bearer header (the app)."""

import sqlite3

from fastapi import Cookie, Depends, Header, HTTPException, Request

from listhaven.accounts.store import session_user
from listhaven.accounts.tokens import token_user
from listhaven.deps import get_db, get_now

COOKIE = "lh_session"


def session_token(cookie: str | None, authorization: str | None) -> str | None:
    if authorization and authorization[:7].lower() == "bearer ":
        return authorization[7:].strip() or None
    return cookie


def current_user(
    request: Request,
    lh_session: str | None = Cookie(None),
    authorization: str | None = Header(None),
    db: sqlite3.Connection = Depends(get_db),
    now: int = Depends(get_now),
) -> str:
    """Session cookie, device token (Bearer) or API token (Bearer). A read-only API token only passes GET."""
    token = session_token(lh_session, authorization)
    user_id = session_user(db, token, now, request.headers.get("user-agent")) if token else None
    request.state.api_token = False
    if user_id is None and token and authorization:
        if found := token_user(db, token, now):
            user_id, read_only = found
            request.state.api_token = True
            if read_only and request.method not in ("GET", "HEAD", "OPTIONS"):
                raise HTTPException(403, "read-only token")
    if user_id is None:
        raise HTTPException(401, "not signed in")
    request.state.user_id = user_id  # read by notify_changes
    return user_id


def session_only_user(request: Request, user: str = Depends(current_user)) -> str:
    """For account security (tokens, password): an API token must not manage itself or its siblings."""
    if getattr(request.state, "api_token", False):
        raise HTTPException(403, "not allowed with an API token")
    return user
