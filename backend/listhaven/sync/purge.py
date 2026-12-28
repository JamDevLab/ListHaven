"""Removes for good what was deleted long ago, on the server and (with the next pull) on the devices."""

import sqlite3

from listhaven.accounts.store import SESSION_MS
from listhaven.sync.store import _next_seq, delete_list, keep_seq, set_membership

KEEP_MS = 90 * 24 * 3600 * 1000


def _deleted_before(db: sqlite3.Connection, entity: str, now: int) -> list[str]:
    rows = db.execute(
        "SELECT entity_id FROM fields WHERE entity = ? AND field = 'deleted' AND value = 'true' AND hlc < ?",
        (entity, f"{max(0, now - KEEP_MS):015d}"),  # an HLC starts with its time
    )
    return [r["entity_id"] for r in rows]


def purge(db: sqlite3.Connection, now: int) -> int:
    """Returns how many lists and tasks went."""
    db.execute("BEGIN IMMEDIATE")
    try:
        with keep_seq(db):
            seqs = _next_seq(db)
            lists = _deleted_before(db, "lists", now)
            for list_id in lists:
                for m in db.execute("SELECT user_id FROM memberships WHERE list_id = ?", (list_id,)).fetchall():
                    set_membership(db, list_id, m["user_id"], None, now, seqs)  # tells the devices to drop the list
                delete_list(db, list_id)
            tasks = _deleted_before(db, "tasks", now)
            for id_ in tasks:
                scope = db.execute("SELECT scope_list_id FROM fields WHERE entity = 'tasks' AND entity_id = ? LIMIT 1", (id_,)).fetchone()
                db.execute("INSERT INTO departures (seq, list_id, entity_id) VALUES (?, ?, ?)", (next(seqs), scope["scope_list_id"], id_))
                db.execute("DELETE FROM fields WHERE entity = 'tasks' AND entity_id = ?", (id_,))
                # The rows of all members, id "<task>:<user>"; ";" is the character after ":".
                span = (f"{id_}:", f"{id_};")
                db.execute("DELETE FROM fields WHERE entity IN ('taskStars', 'reminders') AND entity_id > ? AND entity_id < ?", span)
                db.execute("DELETE FROM reminders_sent WHERE reminder_id > ? AND reminder_id < ?", span)
        for table in ("invites", "list_invites", "password_resets"):
            db.execute(f"DELETE FROM {table} WHERE expires_at < ?", (now,))
        db.execute("DELETE FROM sessions WHERE last_used < ?", (now - SESSION_MS,))
        db.execute("COMMIT")
        return len(lists) + len(tasks)
    except BaseException:
        db.execute("ROLLBACK")
        raise
