"""Web Push: the server's VAPID key pair, subscriptions and the sender (spec: phase-6-reminders "Reminders")."""

import base64
import logging
import os
import sqlite3
from collections.abc import Callable

import requests
from cryptography.hazmat.primitives import serialization
from py_vapid import Vapid
from pywebpush import webpush

log = logging.getLogger("listhaven")

MAX_ENDPOINT = 2048
KEEP_SECONDS = 24 * 3600  # how long the push service waits for a device that is off; the next day brings a new reminder

# send(subscription, payload): raises on failure; an exception with `.response.status_code` 404/410 means the subscription is gone.
PushSend = Callable[[dict, str], None]


def vapid_subject() -> str:
    return os.environ.get("LISTHAVEN_VAPID_SUBJECT", "").strip() or "mailto:admin@localhost"


def get_vapid(db: sqlite3.Connection) -> tuple[str, str]:
    """(private PEM, public key base64url); created once, then stable."""
    row = db.execute("SELECT private_pem, public_key FROM vapid WHERE id=1").fetchone()
    if row is None:
        v = Vapid()
        v.generate_keys()
        pem = v.private_pem().decode()
        raw = v.public_key.public_bytes(serialization.Encoding.X962, serialization.PublicFormat.UncompressedPoint)
        # OR IGNORE + re-read: two processes starting together end with the same pair.
        db.execute("INSERT OR IGNORE INTO vapid (id, private_pem, public_key) VALUES (1, ?, ?)", (pem, base64.urlsafe_b64encode(raw).rstrip(b"=").decode()))
        row = db.execute("SELECT private_pem, public_key FROM vapid WHERE id=1").fetchone()
    return row["private_pem"], row["public_key"]


def make_sender(private_pem: str) -> PushSend:
    key = Vapid.from_pem(private_pem.encode())
    session = requests.Session()
    session.max_redirects = 0  # raises instead of following, like send_http

    def send(sub: dict, payload: str) -> None:
        webpush(sub, payload, vapid_private_key=key, vapid_claims={"sub": vapid_subject()}, timeout=10, ttl=KEEP_SECONDS, headers={"Urgency": "high"}, requests_session=session)

    return send


def valid_endpoint(endpoint: str) -> bool:
    return endpoint.startswith("https://") and len(endpoint) <= MAX_ENDPOINT


def user_subs(db: sqlite3.Connection, user: str) -> list[dict]:
    rows = db.execute("SELECT endpoint, p256dh, auth FROM push_subs WHERE user_id=?", (user,)).fetchall()
    return [{"endpoint": r["endpoint"], "keys": {"p256dh": r["p256dh"], "auth": r["auth"]}} for r in rows]


def transient(e: Exception) -> bool:
    """No answer, "too many requests" or a server error: worth another try, unlike a refusal."""
    status = getattr(e, "code", None) or getattr(getattr(e, "response", None), "status_code", None)
    return status is None or status == 429 or status >= 500


def push_to_user(db: sqlite3.Connection, subs: list[dict], payload: str, send: PushSend) -> list[str]:
    """Returns the endpoints worth another try."""
    failed = []
    for sub in subs:
        try:
            send(sub, payload)
        except Exception as e:  # one dead device must not stop the others or the loop
            status = getattr(getattr(e, "response", None), "status_code", None)
            if status in (404, 410):
                db.execute("DELETE FROM push_subs WHERE endpoint=?", (sub["endpoint"],))
            else:
                log.warning("web push failed: %s", e)
                if transient(e):
                    failed.append(sub["endpoint"])
    return failed
