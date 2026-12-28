"""Validation, authorization and storage of field changes (spec: "Server storage and authorization")."""

import itertools
import json
import re
import sqlite3
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

from listhaven.sync.hlc import is_valid_hlc, server_tick, too_far_ahead
from listhaven.sync.merge import wins
from listhaven.sync.values import valid_value

ENTITIES = ("lists", "listMembers", "listGroups", "tasks", "taskStars", "userSettings", "reminders", "suggestions")
COMPOUND = ("listMembers", "taskStars", "reminders", "suggestions")  # ids of the form "<part>:<part>"
ID_RE = re.compile(r"[A-Za-z0-9_-]{1,64}")
FIELD_RE = re.compile(r"[A-Za-z][A-Za-z0-9_]{0,40}(\.[A-Za-z0-9_-]{1,64})?")
MAX_VALUE_BYTES = 100 * 1024
WRITERS = ("owner", "editor")


class Rejected(Exception):
    """Carries the short reason string reported to the client."""


def _too_deep(value: Any, levels: int = 20) -> bool:
    """Deep nesting is accepted by the parser but fails when a pull is written: that would stop the scope for every member."""
    if not isinstance(value, (dict, list)):
        return False
    return levels == 0 or any(_too_deep(v, levels - 1) for v in (value.values() if isinstance(value, dict) else value))


def _validate(c: Any, now: int) -> tuple[str, str, str, Any, str]:
    if not isinstance(c, dict):
        raise Rejected("invalid-entity")
    entity, id_, field, hlc = c.get("entity"), c.get("id"), c.get("field"), c.get("hlc")
    if entity not in ENTITIES:
        raise Rejected("invalid-entity")
    parts = id_.split(":") if isinstance(id_, str) else []
    if len(parts) != (2 if entity in COMPOUND else 1) or not all(ID_RE.fullmatch(p) for p in parts):
        raise Rejected("invalid-id")
    if not isinstance(field, str) or not FIELD_RE.fullmatch(field) or "value" not in c:
        raise Rejected("invalid-field")
    if _too_deep(c["value"]):
        raise Rejected("invalid-value")
    try:
        # NaN/Infinity parse in Python but cannot be sent back as JSON: one would break every pull of its scope.
        # The same goes for half a surrogate pair (a cut emoji), which cannot be encoded (UnicodeEncodeError is a ValueError).
        encoded = json.dumps(c["value"], separators=(",", ":"), allow_nan=False, ensure_ascii=False).encode()
    except ValueError:
        raise Rejected("invalid-value") from None
    if len(encoded) > MAX_VALUE_BYTES:
        raise Rejected("value-too-large")
    if not is_valid_hlc(hlc):
        raise Rejected("invalid-hlc")
    if too_far_ahead(hlc, now):
        raise Rejected("hlc-too-far-ahead")
    return entity, id_, field, c["value"], hlc


def _role(db: sqlite3.Connection, list_id: str, user: str) -> str | None:
    row = db.execute("SELECT role FROM memberships WHERE list_id=? AND user_id=?", (list_id, user)).fetchone()
    return row["role"] if row else None


def _require_writer(db: sqlite3.Connection, list_id: str, user: str, not_member_reason: str) -> None:
    role = _role(db, list_id, user)
    if role is None:
        raise Rejected(not_member_reason)
    if role not in WRITERS:
        raise Rejected("forbidden")


def max_seq(db: sqlite3.Connection) -> int:
    # seq is shared by fields and departures: the pull orders both by it.
    return db.execute(
        "SELECT MAX((SELECT COALESCE(MAX(seq), 0) FROM fields), (SELECT COALESCE(MAX(seq), 0) FROM departures))"
    ).fetchone()[0]


def _next_seq(db: sqlite3.Connection) -> Iterator[int]:
    """The seqs for one write transaction; the connection remembers them for `after_commit`."""
    for seq in itertools.count(max_seq(db) + 1):
        db.written.append(seq)
        yield seq


@contextmanager
def keep_seq(db: sqlite3.Connection) -> Iterator[None]:
    """Around deleting rows: devices skip seqs they already passed, so a number must never be given out twice."""
    before = max_seq(db)
    yield
    if max_seq(db) < before:
        # A departure from no list: nobody receives it, it only holds the number.
        db.execute("INSERT INTO departures (seq, list_id, entity_id) VALUES (?, '', '')", (before,))


def delete_list(db: sqlite3.Connection, list_id: str) -> None:
    """All data of a list, inside the caller's transaction and `keep_seq`. Its row in `lists` stays: while it does,
    a late change from a device cannot create the list anew."""
    db.execute("DELETE FROM reminders_sent WHERE substr(reminder_id, 1, instr(reminder_id, ':') - 1) IN"
               " (SELECT entity_id FROM fields WHERE entity='tasks' AND field='listId' AND scope_list_id=?)", (list_id,))
    # Everyone's stars and reminders of its tasks.
    db.execute("DELETE FROM fields WHERE entity IN ('taskStars', 'reminders') AND substr(entity_id, 1, instr(entity_id, ':') - 1) IN"
               " (SELECT entity_id FROM fields WHERE entity='tasks' AND field='listId' AND scope_list_id=?)", (list_id,))
    for table, column in (("fields", "scope_list_id"), ("departures", "list_id"), ("list_invites", "list_id"), ("memberships", "list_id")):
        db.execute(f"DELETE FROM {table} WHERE {column} = ?", (list_id,))


def _write_server_field(
    db: sqlite3.Connection, entity: str, id_: str, field: str, value: Any, scope_list: str | None,
    scope_user: str | None, now: int, seqs: Iterator[int],
) -> None:
    """Writes a server-managed field with a new seq; does nothing when the value is already stored."""
    encoded = json.dumps(value)
    current = db.execute(
        "SELECT value, hlc FROM fields WHERE entity=? AND entity_id=? AND field=?", (entity, id_, field)
    ).fetchone()
    if current and current["value"] == encoded:
        return
    db.execute(
        """INSERT INTO fields (entity, entity_id, field, value, hlc, scope_list_id, scope_user_id, seq)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (entity, entity_id, field) DO UPDATE SET
             value=excluded.value, hlc=excluded.hlc, seq=excluded.seq""",
        (entity, id_, field, encoded, server_tick(current["hlc"] if current else None, now), scope_list, scope_user, next(seqs)),
    )


def set_membership(
    db: sqlite3.Connection, list_id: str, user_id: str, role: str | None, now: int, seqs: Iterator[int]
) -> None:
    """Inserts, updates or (role None) deletes a membership and writes the role and memberCount rows.

    Runs inside the caller's open transaction; `seqs` is the transaction's seq counter.
    """
    if role is None:
        db.execute("DELETE FROM memberships WHERE list_id=? AND user_id=?", (list_id, user_id))
    else:
        db.execute(
            "INSERT INTO memberships (list_id, user_id, role) VALUES (?, ?, ?) "
            "ON CONFLICT (list_id, user_id) DO UPDATE SET role=excluded.role",
            (list_id, user_id, role),
        )
    _write_server_field(db, "listMembers", f"{list_id}:{user_id}", "role", role, None, user_id, now, seqs)
    count = db.execute("SELECT COUNT(*) FROM memberships WHERE list_id=?", (list_id,)).fetchone()[0]
    _write_server_field(db, "lists", list_id, "memberCount", count, list_id, None, now, seqs)


def set_membership_tx(db: sqlite3.Connection, list_id: str, user_id: str, role: str | None, now: int) -> None:
    """set_membership in its own transaction, for callers outside push."""
    db.execute("BEGIN IMMEDIATE")
    try:
        set_membership(db, list_id, user_id, role, now, _next_seq(db))
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def write_server_fields_tx(
    db: sqlite3.Connection, writes: list[tuple[str, str, str, Any, str | None, str | None]], now: int
) -> None:
    """Server-originated field changes (entity, id, field, value, scope_list, scope_user) in one transaction.

    They get a server HLC and a new seq, so devices receive them with their next pull.
    """
    db.execute("BEGIN IMMEDIATE")
    try:
        seqs = _next_seq(db)
        for entity, id_, field, value, scope_list, scope_user in writes:
            _write_server_field(db, entity, id_, field, value, scope_list, scope_user, now, seqs)
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def write_as(
    db: sqlite3.Connection, user: str, changes: list[tuple[str, str, str, Any]], now: int, origin: str = "server"
) -> list[dict]:
    """Server-side writes that go through the full push path (validation, roles of `user`, seq).

    `changes` are (entity, id, field, value); each gets an HLC of `origin` that sorts after the stored one,
    so it wins. Returns one result per change, like push_changes.
    """
    stamped: dict[tuple[str, str, str], str] = {}
    out = []
    for entity, id_, field, value in changes:
        key = (entity, id_, field)
        last = stamped.get(key)
        if last is None:
            row = db.execute("SELECT hlc FROM fields WHERE entity=? AND entity_id=? AND field=?", key).fetchone()
            last = row["hlc"] if row else None
        stamped[key] = hlc = server_tick(last, now, origin)
        out.append({"entity": entity, "id": id_, "field": field, "value": value, "hlc": hlc})
    return push_changes(db, user, out, now)


def repair_membership_rows(db: sqlite3.Connection, now: int) -> None:
    """Writes the role and memberCount rows that older memberships lack. Idempotent."""
    db.execute("BEGIN IMMEDIATE")
    try:
        seqs = _next_seq(db)
        for m in db.execute("SELECT list_id, user_id, role FROM memberships").fetchall():
            set_membership(db, m["list_id"], m["user_id"], m["role"], now, seqs)
        db.execute("COMMIT")
    except BaseException:
        db.execute("ROLLBACK")
        raise


def _list_exists(db: sqlite3.Connection, list_id: str) -> bool:
    return db.execute("SELECT 1 FROM lists WHERE id=?", (list_id,)).fetchone() is not None


def _task_list(db: sqlite3.Connection, task_id: str) -> str | None:
    row = db.execute(
        "SELECT scope_list_id FROM fields WHERE entity='tasks' AND entity_id=? AND field='listId'", (task_id,)
    ).fetchone()
    return row["scope_list_id"] if row else None


def _apply(db: sqlite3.Connection, user: str, c: Any, now: int, seqs: Iterator[int]) -> str:
    """Returns "accepted" or "ignored"; raises Rejected."""
    entity, id_, field, value, hlc = _validate(c, now)
    if (entity, field) in (("lists", "memberCount"), ("listMembers", "role")):
        raise Rejected("server-managed")
    scope_list: str | None = None
    scope_user: str | None = None
    move_from: str | None = None  # set when a task changes list

    # An existing row keeps its owner: knowing an id must not allow overwriting someone else's data.
    existing = db.execute(
        "SELECT scope_list_id, scope_user_id FROM fields WHERE entity=? AND entity_id=? LIMIT 1", (entity, id_)
    ).fetchone()
    if existing:
        if existing["scope_user_id"] is not None:
            accessible = existing["scope_user_id"] == user
        else:
            accessible = _role(db, existing["scope_list_id"], user) is not None
        if not accessible:
            raise Rejected("forbidden")
    if not valid_value(entity, field, value):
        raise Rejected("invalid-value")

    if entity == "lists":
        scope_list = id_
        if _list_exists(db, id_):
            if field in ("deleted", "name") and _role(db, id_, user) != "owner":  # others name it in their member row
                raise Rejected("forbidden")
            _require_writer(db, id_, user, "forbidden")
        else:
            # First change of an unknown list creates it. Nothing below can reject, so no cleanup is needed.
            db.execute("INSERT INTO lists (id, created_at) VALUES (?, ?)", (id_, now))
            set_membership(db, id_, user, "owner", now, seqs)
    elif entity == "tasks":
        stored = _task_list(db, id_)
        if field == "listId":
            if not isinstance(value, str) or not _list_exists(db, value):
                raise Rejected("unknown-scope")
            if stored is None:
                _require_writer(db, value, user, "not-a-member")
            else:
                _require_writer(db, stored, user, "forbidden")
                if value != stored:
                    move_from = stored
            scope_list = value
        else:
            if stored is None:
                raise Rejected("unknown-scope")
            _require_writer(db, stored, user, "forbidden")
            scope_list = stored
    elif entity == "suggestions":  # list scope like tasks, id "<list>:<name key>"
        list_id = id_.split(":")[0]
        if not _list_exists(db, list_id):
            raise Rejected("unknown-scope")
        _require_writer(db, list_id, user, "not-a-member")
        scope_list = list_id
    elif entity in ("taskStars", "reminders"):  # per user, one row per task: id "<task>:<user>"
        task_id, star_user = id_.split(":")
        if star_user != user:
            raise Rejected("forbidden")
        task_list = _task_list(db, task_id)
        if task_list is None:
            raise Rejected("unknown-scope")
        if _role(db, task_list, user) is None:
            raise Rejected("not-a-member")
        scope_user = user
    elif entity == "listMembers":
        list_id, member = id_.split(":")
        if member != user:
            raise Rejected("forbidden")
        if _role(db, list_id, user) is None:
            raise Rejected("not-a-member")
        scope_user = user
    elif entity == "userSettings":
        if id_ != user:
            raise Rejected("forbidden")
        scope_user = user
    else:  # listGroups
        scope_user = user

    current = db.execute(
        "SELECT hlc FROM fields WHERE entity=? AND entity_id=? AND field=?", (entity, id_, field)
    ).fetchone()
    if not wins(current, {"value": value, "hlc": hlc}):
        return "ignored"

    if move_from is not None:
        # A move changes who may read the task, so it needs write access in the target list too.
        _require_writer(db, scope_list, user, "not-a-member")

    db.execute(
        """INSERT INTO fields (entity, entity_id, field, value, hlc, scope_list_id, scope_user_id, seq)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?)
           ON CONFLICT (entity, entity_id, field) DO UPDATE SET
             value=excluded.value, hlc=excluded.hlc, scope_list_id=excluded.scope_list_id,
             scope_user_id=excluded.scope_user_id, seq=excluded.seq""",
        (entity, id_, field, json.dumps(value), hlc, scope_list, scope_user, next(seqs)),
    )
    if move_from is not None:
        db.execute(
            "INSERT INTO departures (seq, list_id, entity_id) VALUES (?, ?, ?)", (next(seqs), move_from, id_)
        )
        # New seqs so members of the target list, who pull from their own cursor, receive the whole task.
        others = db.execute(
            "SELECT field FROM fields WHERE entity='tasks' AND entity_id=? AND field != ? ORDER BY seq", (id_, field)
        ).fetchall()
        for row in others:
            db.execute(
                "UPDATE fields SET scope_list_id=?, seq=? WHERE entity='tasks' AND entity_id=? AND field=?",
                (scope_list, next(seqs), id_, row["field"]),
            )
        # Its photo goes along. Only out of the old list, where the user may write: naming a photo of another one gives nothing.
        db.execute(
            "UPDATE OR IGNORE photos SET list_id = ? WHERE list_id = ? AND id ="
            " (SELECT json_extract(value, '$.id') FROM fields WHERE entity = 'tasks' AND entity_id = ? AND field = 'attrs.photo')",
            (scope_list, move_from, id_),
        )
    return "accepted"


def _rank(c: Any) -> int:
    """Lists first, then task list ids: the scope must be known before the changes that depend on it."""
    if not isinstance(c, dict):
        return 3
    if c.get("entity") == "lists":
        return 0
    return 1 if c.get("entity") == "tasks" and c.get("field") == "listId" else 2


def push_changes(db: sqlite3.Connection, user: str, changes: list[Any], now: int) -> list[dict]:
    db.execute("BEGIN IMMEDIATE")
    try:
        seqs = _next_seq(db)
        results: list[dict] = [{}] * len(changes)
        # Merging per field is order-independent, so applying in dependency order is safe; results keep request order.
        for i in sorted(range(len(changes)), key=lambda i: _rank(changes[i])):
            try:
                results[i] = {"status": _apply(db, user, changes[i], now, seqs)}
            except Rejected as e:
                results[i] = {"status": "rejected", "reason": str(e)}
        db.execute("COMMIT")
        return results
    except BaseException:
        db.execute("ROLLBACK")
        raise


def pull_changes(
    db: sqlite3.Connection, user: str, since: int, limit: int, list_id: str | None = None
) -> tuple[list[sqlite3.Row], int, bool]:
    """Rows after `since` in seq order. With `list_id` (a backfill): only that list's rows, no departures."""
    if list_id is not None:
        rows = db.execute(
            """SELECT entity, entity_id, field, value, hlc, seq FROM fields
               WHERE seq > ? AND scope_list_id = ? ORDER BY seq LIMIT ?""",
            (since, list_id, limit + 1),
        ).fetchall()
    else:
        # A departure reads as a change of the task's listId (current value and hlc) for members of the old list.
        # A task that is gone for good reads as moved to "-", a list no device has: the devices then drop it.
        rows = db.execute(
            """SELECT entity, entity_id, field, value, hlc, seq FROM fields
               WHERE seq > :since AND (scope_user_id = :user
                                       OR scope_list_id IN (SELECT list_id FROM memberships WHERE user_id = :user))
               UNION ALL
               SELECT 'tasks', d.entity_id, 'listId', COALESCE(f.value, '"-"'), COALESCE(f.hlc, '000000000000000:00000:server'), d.seq FROM departures d
               LEFT JOIN fields f ON f.entity = 'tasks' AND f.entity_id = d.entity_id AND f.field = 'listId'
               WHERE d.seq > :since AND d.list_id IN (SELECT list_id FROM memberships WHERE user_id = :user)
               ORDER BY seq LIMIT :limit""",
            {"since": since, "user": user, "limit": limit + 1},
        ).fetchall()
    more = len(rows) > limit
    rows = rows[:limit]
    return rows, rows[-1]["seq"] if rows else since, more
