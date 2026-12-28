"""List members and list invite links. All membership changes go through set_membership (role and count rows)."""

import json
import secrets
import sqlite3
from contextlib import contextmanager

from fastapi import HTTPException

from listhaven.accounts.avatar import read_avatar
from listhaven.accounts.store import INVITE_MS, _insert_user, sha256
from listhaven.sync.store import _next_seq, _role, set_membership

RANK = {"viewer": 0, "editor": 1, "owner": 2}


class NoSlot(Exception):
    """The link is valid but has no registrations left."""


@contextmanager
def tx(db: sqlite3.Connection):
    """One BEGIN IMMEDIATE transaction; the write lock also makes the checks inside it race-free."""
    db.execute("BEGIN IMMEDIATE")
    try:
        yield
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def _owner_count(db: sqlite3.Connection, list_id: str) -> int:
    return db.execute("SELECT COUNT(*) FROM memberships WHERE list_id=? AND role='owner'", (list_id,)).fetchone()[0]


def _require_owner(db: sqlite3.Connection, list_id: str, user: str) -> None:
    if _role(db, list_id, user) != "owner":  # members and strangers get the same answer
        raise HTTPException(403, "owner only")


def members(db: sqlite3.Connection, list_id: str, user: str) -> list[dict]:
    if _role(db, list_id, user) is None:
        raise HTTPException(403, "not a member")
    rows = db.execute(
        """SELECT u.id, u.handle, u.display_name, u.avatar, m.role FROM memberships m JOIN users u ON u.id = m.user_id
           WHERE m.list_id = ? ORDER BY u.handle""",
        (list_id,),
    ).fetchall()
    return [{"userId": r["id"], "handle": r["handle"], "displayName": r["display_name"], "avatar": read_avatar(r["avatar"]), "role": r["role"]} for r in rows]


def _revoke_links(db: sqlite3.Connection, list_id: str, now: int) -> None:
    """Links work more than once, so whoever lost access or rights could take them back with an old one."""
    db.execute("UPDATE list_invites SET revoked_at = ? WHERE list_id = ? AND revoked_at IS NULL", (now, list_id))


def change_role(db: sqlite3.Connection, list_id: str, user: str, target: str, role: str, now: int) -> None:
    with tx(db):
        _require_owner(db, list_id, user)
        current = _role(db, list_id, target)
        if current is None:
            raise HTTPException(404, "not a member")
        if current == "owner" and role != "owner" and _owner_count(db, list_id) == 1:
            raise HTTPException(409, "a list needs an owner")
        set_membership(db, list_id, target, role, now, _next_seq(db))
        if RANK[role] < RANK[current]:
            _revoke_links(db, list_id, now)


def remove_member(db: sqlite3.Connection, list_id: str, user: str, target: str, now: int) -> None:
    with tx(db):
        if _role(db, list_id, user) is None:
            raise HTTPException(403, "not a member")
        if target != user:
            _require_owner(db, list_id, user)
        current = _role(db, list_id, target)
        if current is None:
            raise HTTPException(404, "not a member")
        if current == "owner" and _owner_count(db, list_id) == 1:
            raise HTTPException(409, "a list needs an owner")
        set_membership(db, list_id, target, None, now, _next_seq(db))
        if target != user:
            _revoke_links(db, list_id, now)


def create_link(db: sqlite3.Connection, list_id: str, user: str, role: str, registrations: int, now: int) -> dict:
    with tx(db):
        _require_owner(db, list_id, user)
        token, id_, expires_at = secrets.token_urlsafe(32), secrets.token_urlsafe(6), now + INVITE_MS
        db.execute(
            """INSERT INTO list_invites (id, token_hash, list_id, role, created_by, created_at, expires_at, registrations_left)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (id_, sha256(token), list_id, role, user, now, expires_at, registrations),
        )
    return {"id": id_, "token": token, "expiresAt": expires_at}


def active_links(db: sqlite3.Connection, list_id: str, user: str, now: int) -> list[dict]:
    _require_owner(db, list_id, user)
    rows = db.execute(
        """SELECT id, role, registrations_left, expires_at FROM list_invites
           WHERE list_id = ? AND revoked_at IS NULL AND expires_at > ? ORDER BY created_at, id""",
        (list_id, now),
    ).fetchall()
    return [{"id": r["id"], "role": r["role"], "registrationsLeft": r["registrations_left"], "expiresAt": r["expires_at"]} for r in rows]


def revoke_link(db: sqlite3.Connection, list_id: str, user: str, invite_id: str, now: int) -> None:
    _require_owner(db, list_id, user)
    cur = db.execute(
        "UPDATE list_invites SET revoked_at = ? WHERE id = ? AND list_id = ? AND revoked_at IS NULL",
        (now, invite_id, list_id),
    )
    if cur.rowcount != 1:
        raise HTTPException(404, "invite not found")


def _live_link(db: sqlite3.Connection, token: str, now: int) -> sqlite3.Row | None:
    """The link plus the list's name, or None if unknown, revoked, expired, or its list is gone or deleted."""
    row = db.execute(
        """SELECT i.list_id, i.role, i.expires_at, i.registrations_left,
                  (SELECT value FROM fields WHERE entity='lists' AND entity_id=i.list_id AND field='name') AS name,
                  (SELECT value FROM fields WHERE entity='lists' AND entity_id=i.list_id AND field='deleted') AS deleted
           FROM list_invites i JOIN lists l ON l.id = i.list_id
           WHERE i.token_hash = ? AND i.revoked_at IS NULL AND i.expires_at > ?""",
        (sha256(token), now),
    ).fetchone()
    return None if row is None or row["deleted"] == "true" else row


def link_info(db: sqlite3.Connection, token: str, now: int, open_registration: bool) -> dict | None:
    row = _live_link(db, token, now)
    if row is None:
        return None
    name = json.loads(row["name"]) if row["name"] else ""
    return {
        "listName": name if isinstance(name, str) else "",
        "role": row["role"],
        "expiresAt": row["expires_at"],
        "canRegister": open_registration and row["registrations_left"] > 0,
    }


def accept(db: sqlite3.Connection, user: str, token: str, now: int) -> tuple[str, str] | None:
    """(list id, resulting role), or None if the link is not valid. A member keeps a higher role."""
    with tx(db):
        link = _live_link(db, token, now)
        if link is None:
            return None
        list_id, role = link["list_id"], link["role"]
        current = _role(db, list_id, user)
        if current is None or RANK[role] > RANK[current]:
            set_membership(db, list_id, user, role, now, _next_seq(db))
            return list_id, role
        return list_id, current


def register(db: sqlite3.Connection, token: str, handle: str, display_name: str, password: str, now: int) -> str | None:
    """New account id, or None if the link is not valid. Raises NoSlot, or sqlite3.IntegrityError if the handle is taken
    (the slot is then not used up: the transaction rolls back)."""
    with tx(db):
        link = _live_link(db, token, now)
        if link is None:
            return None
        cur = db.execute(
            """UPDATE list_invites SET registrations_left = registrations_left - 1
               WHERE token_hash = ? AND registrations_left > 0 AND revoked_at IS NULL AND expires_at > ?""",
            (sha256(token), now),
        )
        if cur.rowcount != 1:
            raise NoSlot
        user_id = _insert_user(db, handle, display_name, password, 0, now)
        set_membership(db, link["list_id"], user_id, link["role"], now, _next_seq(db))
        return user_id
