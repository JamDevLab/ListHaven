"""What an admin does with other accounts: lock, unlock, delete, and (main admin) give or take the admin role.

`users.is_admin` is a rank: 0, 1 = admin, 2 = main admin. Everyone acts only on lower ranks, so admins cannot push each
other out, and the main admin, whom nobody outranks, always remains.
"""

import sqlite3
from typing import Literal

from listhaven.accounts.store import is_locked
from listhaven.sharing.store import _owner_count, tx
from listhaven.sync.store import _next_seq, delete_list, keep_seq, set_membership

Action = Literal["lock", "unlock", "delete", "make-admin", "remove-admin"]
MAIN_ADMIN = 2


class NotAllowed(Exception):
    pass


def outranks(db: sqlite3.Connection, admin: str, target: str) -> bool:
    return db.execute(
        "SELECT 1 FROM users a, users t WHERE a.id = ? AND a.locked_at IS NULL AND t.id = ? AND a.is_admin > t.is_admin", (admin, target)
    ).fetchone() is not None


def act(db: sqlite3.Connection, admin: str, target: str, action: Action, now: int) -> None:
    """Raises NotAllowed. The ranks are read under the write lock: two admins may act at the same time."""
    with tx(db):
        if not outranks(db, admin, target):
            raise NotAllowed
        if action in ("make-admin", "remove-admin"):
            if db.execute("SELECT is_admin FROM users WHERE id = ?", (admin,)).fetchone()["is_admin"] != MAIN_ADMIN:
                raise NotAllowed
            if action == "make-admin" and is_locked(db, target):
                raise NotAllowed
            db.execute("UPDATE users SET is_admin = ? WHERE id = ?", (int(action == "make-admin"), target))
            if action == "remove-admin":
                _drop_admin_links(db, target)
        elif action == "unlock":
            db.execute("UPDATE users SET locked_at = NULL WHERE id = ?", (target,))
        else:
            _shut_out(db, target)
            if action == "lock":
                db.execute("UPDATE users SET locked_at = ? WHERE id = ?", (now, target))
            else:
                _delete(db, target, now)


def _drop_admin_links(db: sqlite3.Connection, user: str) -> None:
    """Links an admin made would still let them in, or into other accounts, after the role is gone."""
    db.execute("DELETE FROM invites WHERE created_by = ? AND used_by IS NULL", (user,))
    # Who made a reset link is not stored, so all open ones go; a new one is quickly made.
    db.execute("DELETE FROM password_resets")


def _shut_out(db: sqlite3.Connection, user: str) -> None:
    """API tokens stay: they do nothing while the account is locked, and work again afterwards."""
    if db.execute("SELECT is_admin FROM users WHERE id = ?", (user,)).fetchone()["is_admin"]:
        _drop_admin_links(db, user)
    for table in ("sessions", "action_tokens", "password_resets"):  # sessions take their push subscriptions along
        db.execute(f"DELETE FROM {table} WHERE user_id = ?", (user,))
    db.execute("DELETE FROM list_invites WHERE created_by = ?", (user,))


def _delete(db: sqlite3.Connection, user: str, now: int) -> None:
    """Lists nobody else is in go with the account. A shared list stays, and gets a new owner if this was the only one."""
    with keep_seq(db):
        seqs = _next_seq(db)
        for m in db.execute("SELECT list_id, role FROM memberships WHERE user_id = ?", (user,)).fetchall():
            heir = db.execute(
                "SELECT m.user_id FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.list_id = ? AND m.user_id != ?"
                " ORDER BY m.role = 'owner' DESC, m.role = 'editor' DESC, u.locked_at IS NOT NULL, u.created_at LIMIT 1", (m["list_id"], user)
            ).fetchone()
            if heir is None:
                delete_list(db, m["list_id"])
                db.execute("DELETE FROM lists WHERE id = ?", (m["list_id"],))
                continue
            if m["role"] == "owner" and _owner_count(db, m["list_id"]) == 1:
                set_membership(db, m["list_id"], heir["user_id"], "owner", now, seqs)
            set_membership(db, m["list_id"], user, None, now, seqs)
        db.execute("DELETE FROM fields WHERE scope_user_id = ?", (user,))
        db.execute("DELETE FROM reminders_sent WHERE substr(reminder_id, instr(reminder_id, ':') + 1) = ?", (user,))
        for table in ("api_tokens", "push_subs", "ntfy_auth", "identities"):
            db.execute(f"DELETE FROM {table} WHERE user_id = ?", (user,))
        db.execute("DELETE FROM users WHERE id = ?", (user,))
