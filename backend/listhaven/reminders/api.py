import asyncio
import base64
import logging
import sqlite3
import urllib.error
from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import Response

from listhaven.accounts.store import sha256
from listhaven.auth import COOKIE, current_user, session_only_user, session_token
from listhaven.db import connect
from listhaven.deps import get_db, get_now
from listhaven.reminders.push import get_vapid, make_sender, valid_endpoint
from listhaven.reminders.store import ActionError, build_ntfy, build_webhook, field, ntfy_auth, origin_of, public_url, run_action, send_due_reminders
from listhaven.sync.events import notify_changes
from listhaven.sync.values import valid_https_url

log = logging.getLogger("listhaven")
router = APIRouter()


@router.post("/reminders/action/{token}", status_code=204, dependencies=[Depends(notify_changes)])
def action(token: str, do: Literal["done", "later"], db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)):
    """Called by the buttons of an ntfy notification; the token is the authorization."""
    try:
        run_action(db, token, do, now)
    except ActionError as e:
        raise HTTPException(e.status, e.detail) from None
    return Response(status_code=204)


class Keys(BaseModel):
    p256dh: str = Field(min_length=1, max_length=256)
    auth: str = Field(min_length=1, max_length=256)


class Subscription(BaseModel):
    endpoint: str
    keys: Keys


class Endpoint(BaseModel):
    endpoint: str


@router.get("/push/key")
def push_key(db: sqlite3.Connection = Depends(get_db)) -> dict:
    return {"key": get_vapid(db)[1]}


@router.post("/push/subscribe", status_code=204)
def push_subscribe(body: Subscription, request: Request, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)):
    if not valid_endpoint(body.endpoint):
        raise HTTPException(422, "endpoint must be an https address")
    session = session_token(request.cookies.get(COOKIE), request.headers.get("authorization"))
    # Upsert: a browser that signs in as someone else takes its endpoint over.
    db.execute(
        "INSERT INTO push_subs (endpoint, user_id, p256dh, auth, created_at, session_hash) VALUES (?, ?, ?, ?, ?, ?) "
        "ON CONFLICT(endpoint) DO UPDATE SET user_id=excluded.user_id, p256dh=excluded.p256dh, auth=excluded.auth, "
        "session_hash=excluded.session_hash",
        (body.endpoint, user, body.keys.p256dh, body.keys.auth, now, sha256(session) if session else None),
    )
    return Response(status_code=204)


@router.post("/push/unsubscribe", status_code=204)
def push_unsubscribe(body: Endpoint, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)):
    db.execute("DELETE FROM push_subs WHERE endpoint=? AND user_id=?", (body.endpoint, user))
    return Response(status_code=204)


class NtfyToken(BaseModel):
    token: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[\x21-\x7e]+$", max_length=256)]


class NtfyLogin(BaseModel):
    user: Annotated[str, StringConstraints(strip_whitespace=True, pattern=r"^[^:]+$", max_length=128)]
    password: str = Field(min_length=1, max_length=256)


@router.get("/me/ntfy-auth")
def ntfy_auth_state(user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)) -> dict:
    """Only whether there is a sign-in for the saved address; the token or password is never given out."""
    url = field(db, "userSettings", user, "ntfyUrl")
    return {"set": bool(url and valid_https_url(url) and ntfy_auth(db, user, url))}


@router.post("/me/ntfy-auth", status_code=204)
def set_ntfy_auth(body: NtfyToken | NtfyLogin, user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    url = field(db, "userSettings", user, "ntfyUrl")
    if url is None or not valid_https_url(url):
        raise HTTPException(409, "no valid https ntfy address saved")
    if isinstance(body, NtfyToken):
        header = f"Bearer {body.token}"
    else:
        header = "Basic " + base64.b64encode(f"{body.user}:{body.password}".encode()).decode()
    db.execute("INSERT OR REPLACE INTO ntfy_auth (user_id, origin, header) VALUES (?, ?, ?)", (user, origin_of(url), header))
    return Response(status_code=204)


@router.delete("/me/ntfy-auth", status_code=204)
def delete_ntfy_auth(user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)):
    db.execute("DELETE FROM ntfy_auth WHERE user_id=?", (user,))
    return Response(status_code=204)


def _send_test(request: Request, service: str, url: str, headers: dict[str, str], body: bytes) -> dict:
    try:
        request.app.state.send(url, headers, body)
    except urllib.error.HTTPError as e:
        raise HTTPException(502, f"{service} answered HTTP {e.code}") from None
    except Exception:
        raise HTTPException(502, f"could not reach {service}") from None
    return {"ok": True}


@router.post("/me/ntfy-test")
def ntfy_test(request: Request, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)) -> dict:
    url = field(db, "userSettings", user, "ntfyUrl")
    if url is None or not valid_https_url(url):
        raise HTTPException(502, "no valid https ntfy address saved")
    headers, body = build_ntfy("ListHaven", "Test notification", public_url(), [])
    return _send_test(request, "ntfy", url, headers | ntfy_auth(db, user, url), body)


@router.post("/me/webhook-test")
def webhook_test(request: Request, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)) -> dict:
    url = field(db, "userSettings", user, "reminderWebhookUrl")
    if url is None or not valid_https_url(url):
        raise HTTPException(502, "no valid https webhook address saved")
    return _send_test(request, "the webhook", url, *build_webhook("ListHaven", "Test notification", url=public_url()))


async def scheduler(app) -> None:
    """Every 60 s sends due reminders and the news of shared lists. Started only with the real clock (see create_app)."""

    def tick() -> None:
        db = connect(app.state.db_path)
        try:
            push = getattr(app.state, "push", None) or make_sender(get_vapid(db)[0])
            send_due_reminders(db, app.state.now(), app.state.send, public_url(), push)
            app.state.news.send_due(db, app.state.now(), app.state.send, public_url(), push)
        finally:
            db.close()

    while True:
        try:
            await asyncio.to_thread(tick)
        except Exception:
            log.exception("reminder scheduler failed")
        await asyncio.sleep(60)
