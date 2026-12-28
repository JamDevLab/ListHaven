"""API tokens: random `lh_` + 32 bytes, only the SHA-256 is stored (like sessions)."""

import base64
import binascii
import secrets
import sqlite3
import uuid

from listhaven.accounts.store import is_locked, sha256

PREFIX = "lh_"
TOUCH_MS = 60 * 1000  # last_used is refreshed at most this often


def create_token(db: sqlite3.Connection, user_id: str, name: str, read_only: bool, now: int) -> tuple[str, str]:
    """Returns (id, token); the token cannot be read again."""
    id_, token = str(uuid.uuid4()), PREFIX + secrets.token_urlsafe(32)
    db.execute(
        "INSERT INTO api_tokens (id, user_id, name, token_hash, read_only, created_at) VALUES (?, ?, ?, ?, ?, ?)",
        (id_, user_id, name, sha256(token), int(read_only), now),
    )
    return id_, token


def list_tokens(db: sqlite3.Connection, user_id: str) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT id, name, read_only, created_at, last_used FROM api_tokens WHERE user_id = ? ORDER BY created_at", (user_id,)
    ).fetchall()


def delete_token(db: sqlite3.Connection, user_id: str, id_: str) -> bool:
    return db.execute("DELETE FROM api_tokens WHERE id = ? AND user_id = ?", (id_, user_id)).rowcount > 0


def token_user(db: sqlite3.Connection, token: str, now: int) -> tuple[str, bool] | None:
    """(user id, read only) for a valid token; notes the use."""
    row = db.execute("SELECT user_id, read_only, last_used FROM api_tokens WHERE token_hash = ?", (sha256(token),)).fetchone()
    if row is None or is_locked(db, row["user_id"]):
        return None
    if row["last_used"] is None or now - row["last_used"] >= TOUCH_MS:
        db.execute("UPDATE api_tokens SET last_used = ? WHERE token_hash = ?", (now, sha256(token)))
    return row["user_id"], bool(row["read_only"])


def basic_user(db: sqlite3.Connection, authorization: str | None, now: int) -> tuple[str, bool] | None:
    """For CalDAV: `Authorization: Basic base64(handle:token)` -> (user id, read only), or None."""
    if not authorization or authorization[:6].lower() != "basic ":
        return None
    try:
        handle, _, token = base64.b64decode(authorization[6:].strip(), validate=True).decode().partition(":")
    except (binascii.Error, UnicodeDecodeError):
        return None
    found = token_user(db, token, now)
    if found is None:
        return None
    owner = db.execute("SELECT handle FROM users WHERE id = ?", (found[0],)).fetchone()
    return found if owner and owner["handle"] == handle.lower() else None
