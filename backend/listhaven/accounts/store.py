"""Accounts, sessions and invites. Tokens are random; only their SHA-256 is stored."""

import hashlib
import secrets
import sqlite3
import threading
import uuid

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerifyMismatchError

from listhaven.accounts.avatar import first_avatar

SESSION_MS = 90 * 24 * 3600 * 1000  # idle lifetime
TOUCH_MS = 3600 * 1000  # last_used is refreshed at most this often
INVITE_MS = 7 * 24 * 3600 * 1000
RESET_MS = 24 * 3600 * 1000

hasher = PasswordHasher()
# Verified against when the handle is unknown, so both failures cost the same time.
DUMMY_HASH = hasher.hash("not-a-real-password")
# One Argon2 run takes 64 MB: many sign-ins at once must not use up the memory of a small server.
HASHING = threading.BoundedSemaphore(4)


def _hash(password: str) -> str:
    with HASHING:
        return hasher.hash(password)


def sha256(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def has_password_user(db: sqlite3.Connection) -> bool:
    return db.execute("SELECT 1 FROM users WHERE password_hash IS NOT NULL").fetchone() is not None


def check_password(db: sqlite3.Connection, handle: str, password: str) -> str | None:
    """Returns the user id if the credentials are right."""
    row = db.execute("SELECT id, password_hash FROM users WHERE handle = ?", (handle,)).fetchone()
    stored = row["password_hash"] if row and row["password_hash"] else DUMMY_HASH
    try:
        with HASHING:
            hasher.verify(stored, password)
    except (VerifyMismatchError, InvalidHashError):
        return None
    if stored is DUMMY_HASH:
        return None
    if hasher.check_needs_rehash(stored):
        db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (_hash(password), row["id"]))
    return row["id"]


def _insert_user(db: sqlite3.Connection, handle: str, display_name: str, password: str, is_admin: int, now: int) -> str:
    """An empty password: only the OpenID Connect provider lets this account in. It is stored as "", which no password matches."""
    user_id = str(uuid.uuid4())
    db.execute(
        "INSERT INTO users (id, created_at, handle, display_name, password_hash, is_admin, avatar) VALUES (?, ?, ?, ?, ?, ?, ?)",
        (user_id, now, handle, display_name, password and _hash(password), is_admin, first_avatar(db)),
    )
    return user_id


def create_first_admin(db: sqlite3.Connection, handle: str, display_name: str, password: str, now: int) -> str | None:
    """None if someone else set up the server in the meantime. Raises sqlite3.IntegrityError if the handle is taken."""
    db.execute("BEGIN IMMEDIATE")
    try:
        if has_password_user(db):
            db.execute("ROLLBACK")
            return None
        user_id = _insert_user(db, handle, display_name, password, 2, now)  # the main admin, see manage.py
        db.execute("COMMIT")
        return user_id
    except BaseException:
        db.execute("ROLLBACK")
        raise


def register_with_invite(
    db: sqlite3.Connection, token: str, handle: str, display_name: str, password: str, now: int
) -> str | None:
    """None if the invite is unknown, used or expired. Raises sqlite3.IntegrityError if the handle is taken."""
    db.execute("BEGIN IMMEDIATE")  # takes the write lock first, so two requests cannot both use one invite
    try:
        if invite_expiry(db, token, now) is None:
            db.execute("ROLLBACK")
            return None
        user_id = _insert_user(db, handle, display_name, password, 0, now)
        db.execute("UPDATE invites SET used_by = ?, used_at = ? WHERE token_hash = ?", (user_id, now, sha256(token)))
        db.execute("COMMIT")
        return user_id
    except BaseException:
        db.execute("ROLLBACK")
        raise


def register_identity(db: sqlite3.Connection, issuer: str, subject: str, handle: str, display_name: str, invite: str | None, now: int) -> str | None:
    """A new account without a password for a person at the provider. None if `invite` is given and not valid."""
    db.execute("BEGIN IMMEDIATE")
    try:
        if (invite and invite_expiry(db, invite, now) is None) or identity_user(db, issuer, subject):
            db.execute("ROLLBACK")
            return None
        free, n = handle, 1
        while db.execute("SELECT 1 FROM users WHERE handle = ?", (free,)).fetchone():
            n += 1
            free = f"{handle}{n}"
        user_id = _insert_user(db, free, display_name, "", 0, now)
        db.execute("INSERT INTO identities (issuer, subject, user_id, created_at) VALUES (?, ?, ?, ?)", (issuer, subject, user_id, now))
        if invite:
            db.execute("UPDATE invites SET used_by = ?, used_at = ? WHERE token_hash = ?", (user_id, now, sha256(invite)))
        db.execute("COMMIT")
        return user_id
    except BaseException:
        db.execute("ROLLBACK")
        raise


def identity_user(db: sqlite3.Connection, issuer: str, subject: str) -> str | None:
    row = db.execute("SELECT user_id FROM identities WHERE issuer = ? AND subject = ?", (issuer, subject)).fetchone()
    return row["user_id"] if row else None


def has_identity(db: sqlite3.Connection, user_id: str) -> bool:
    return db.execute("SELECT 1 FROM identities WHERE user_id = ?", (user_id,)).fetchone() is not None


def link_identity(db: sqlite3.Connection, user_id: str, issuer: str, subject: str, now: int) -> bool:
    """False if the account has a link already, or that person has another account."""
    try:
        db.execute("INSERT INTO identities (issuer, subject, user_id, created_at) VALUES (?, ?, ?, ?)", (issuer, subject, user_id, now))
    except sqlite3.IntegrityError:
        return False
    return True


def create_invite(db: sqlite3.Connection, admin_id: str, now: int) -> tuple[str, int]:
    token = secrets.token_urlsafe(32)
    expires_at = now + INVITE_MS
    db.execute(
        "INSERT INTO invites (token_hash, created_by, created_at, expires_at) VALUES (?, ?, ?, ?)",
        (sha256(token), admin_id, now, expires_at),
    )
    return token, expires_at


def invite_expiry(db: sqlite3.Connection, token: str, now: int) -> int | None:
    row = db.execute(
        "SELECT expires_at FROM invites WHERE token_hash = ? AND used_by IS NULL AND expires_at > ?",
        (sha256(token), now),
    ).fetchone()
    return row["expires_at"] if row else None


def set_password(db: sqlite3.Connection, user_id: str, password: str, keep_token: str | None = None) -> None:
    """Ends every session of the user except `keep_token`'s: whoever knew the old password is out. API tokens stay."""
    password_hash = _hash(password)
    db.execute("BEGIN IMMEDIATE")
    try:
        _replace_password(db, user_id, password_hash, keep_token)
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def _replace_password(db: sqlite3.Connection, user_id: str, password_hash: str, keep_token: str | None = None) -> None:
    db.execute("UPDATE users SET password_hash = ? WHERE id = ?", (password_hash, user_id))
    db.execute("DELETE FROM sessions WHERE user_id = ? AND token_hash != ?", (user_id, sha256(keep_token or "")))
    db.execute("DELETE FROM password_resets WHERE user_id = ?", (user_id,))


def create_reset(db: sqlite3.Connection, user_id: str, now: int) -> tuple[str, int]:
    """A link for a new password. The old password works until the link is used."""
    token = secrets.token_urlsafe(32)
    expires_at = now + RESET_MS
    db.execute("INSERT OR REPLACE INTO password_resets (user_id, token_hash, expires_at) VALUES (?, ?, ?)", (user_id, sha256(token), expires_at))
    return token, expires_at


def reset_info(db: sqlite3.Connection, token: str, now: int) -> sqlite3.Row | None:
    return db.execute(
        "SELECT u.id, u.handle, r.expires_at FROM password_resets r JOIN users u ON u.id = r.user_id WHERE r.token_hash = ? AND r.expires_at > ? AND u.locked_at IS NULL",
        (sha256(token), now),
    ).fetchone()


def use_reset(db: sqlite3.Connection, token: str, password: str, now: int) -> bool:
    if reset_info(db, token, now) is None:  # before the slow hash
        return False
    password_hash = _hash(password)
    db.execute("BEGIN IMMEDIATE")  # checked again under the lock, so two requests cannot both use one link
    try:
        row = reset_info(db, token, now)
        if row:
            _replace_password(db, row["id"], password_hash)
        db.execute("COMMIT")
        return row is not None
    except BaseException:
        db.execute("ROLLBACK")
        raise


def is_locked(db: sqlite3.Connection, user_id: str) -> bool:
    return db.execute("SELECT 1 FROM users WHERE id = ? AND locked_at IS NOT NULL", (user_id,)).fetchone() is not None


def create_session(db: sqlite3.Connection, user_id: str, now: int, device: str | None = None) -> str | None:
    """None for a locked account, or one deleted while its password was checked."""
    token = secrets.token_urlsafe(32)
    made = db.execute(
        "INSERT INTO sessions (token_hash, user_id, created_at, last_used, id, device)"
        " SELECT ?, id, ?, ?, ?, ? FROM users WHERE id = ? AND locked_at IS NULL",
        (sha256(token), now, now, uuid.uuid4().hex, device and device[:300], user_id),
    )
    return token if made.rowcount else None


def session_user(db: sqlite3.Connection, token: str, now: int, device: str | None = None) -> str | None:
    token_hash = sha256(token)
    row = db.execute("SELECT user_id, last_used, device FROM sessions WHERE token_hash = ?", (token_hash,)).fetchone()
    if row is None:
        return None
    if now - row["last_used"] > SESSION_MS:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (token_hash,))
        return None
    # Sessions from before user agents were stored get theirs with the next request.
    if now - row["last_used"] >= TOUCH_MS or (device and not row["device"]):
        db.execute("UPDATE sessions SET last_used = ?, device = COALESCE(?, device) WHERE token_hash = ?", (now, device and device[:300], token_hash))
    return row["user_id"]


def delete_session(db: sqlite3.Connection, token: str) -> None:
    db.execute("DELETE FROM sessions WHERE token_hash = ?", (sha256(token),))


def list_sessions(db: sqlite3.Connection, user_id: str, now: int) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT id, token_hash, device, name, created_at, last_used FROM sessions WHERE user_id = ? AND last_used >= ? ORDER BY last_used DESC, created_at DESC",
        (user_id, now - SESSION_MS),
    ).fetchall()


def rename_session(db: sqlite3.Connection, user_id: str, session_id: str, name: str | None) -> bool:
    return db.execute("UPDATE sessions SET name = ? WHERE id = ? AND user_id = ?", (name, session_id, user_id)).rowcount > 0


def delete_session_by_id(db: sqlite3.Connection, user_id: str, session_id: str) -> bool:
    return db.execute("DELETE FROM sessions WHERE id = ? AND user_id = ?", (session_id, user_id)).rowcount > 0


def get_user(db: sqlite3.Connection, user_id: str) -> sqlite3.Row | None:
    return db.execute("SELECT id, handle, display_name, is_admin, avatar, password_hash FROM users WHERE id = ?", (user_id,)).fetchone()


def user_id_of(db: sqlite3.Connection, handle: str) -> str | None:
    row = db.execute("SELECT id FROM users WHERE handle = ? AND password_hash IS NOT NULL", (handle.lower(),)).fetchone()
    return row["id"] if row else None


def list_users(db: sqlite3.Connection, now: int) -> list[sqlite3.Row]:
    return db.execute(
        "SELECT u.id, u.handle, u.display_name, u.is_admin, u.created_at, u.locked_at, u.avatar, MAX(s.last_used) AS seen, COUNT(s.token_hash) AS devices"
        " FROM users u LEFT JOIN sessions s ON s.user_id = u.id AND s.last_used >= ?"
        " WHERE u.password_hash IS NOT NULL GROUP BY u.id ORDER BY u.is_admin DESC, u.created_at", (now - SESSION_MS,)
    ).fetchall()


def database_bytes(db: sqlite3.Connection) -> int:
    return db.execute("SELECT page_count * page_size FROM pragma_page_count(), pragma_page_size()").fetchone()[0]
