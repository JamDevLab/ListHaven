"""Reads and writes for the REST API. Reads fold the `fields` rows; writes go through sync.store.write_as."""

import json
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Any

from listhaven.rest.position import top_key
from listhaven.sync.store import WRITERS, _role, _task_list, write_as


class Failure(Exception):
    def __init__(self, status: int, detail: str):
        self.status, self.detail = status, detail


def iso(now: int) -> str:
    """Like the app's `new Date().toISOString()`."""
    return datetime.fromtimestamp(now / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"


def _fold(rows) -> dict[str, dict[str, Any]]:
    out: dict[str, dict[str, Any]] = {}
    for r in rows:
        out.setdefault(r["entity_id"], {})[r["field"]] = json.loads(r["value"])
    return out


def _task(id_: str, f: dict[str, Any], starred: bool) -> dict:
    return {
        "id": id_, "listId": f.get("listId"), "title": f.get("title", ""), "note": f.get("note"), "done": bool(f.get("done")),
        "doneAt": f.get("doneAt"), "dueDate": f.get("dueDate"), "dueTime": f.get("dueTime"), "rrule": f.get("rrule"),
        "parentId": f.get("parentId"), "position": f.get("position", ""), "starred": starred,
        "attrs": {k[6:]: v for k, v in f.items() if k.startswith("attrs.") and v is not None},
    }


def _starred(db: sqlite3.Connection, user: str) -> set[str]:
    rows = db.execute("SELECT entity_id, field, value FROM fields WHERE entity='taskStars' AND scope_user_id=?", (user,))
    return {id_.split(":")[0] for id_, f in _fold(rows).items() if f.get("starredAt") and not f.get("deleted")}


def lists_of(db: sqlite3.Connection, user: str) -> list[dict]:
    out = []
    for m in db.execute("SELECT list_id, role FROM memberships WHERE user_id=? ORDER BY list_id", (user,)).fetchall():
        f = _fold(db.execute("SELECT entity_id, field, value FROM fields WHERE entity='lists' AND entity_id=?", (m["list_id"],)))
        f = f.get(m["list_id"], {})
        mine = _fold(db.execute(
            "SELECT entity_id, field, value FROM fields WHERE entity='listMembers' AND entity_id=? AND field='name'",
            (f"{m['list_id']}:{user}",))).get(f"{m['list_id']}:{user}", {})
        if f.get("deleted"):
            continue
        out.append({"id": m["list_id"], "name": mine.get("name") or f.get("name", ""), "type": f.get("listType", "todo"), "role": m["role"]})
    return out


def tasks_of(db: sqlite3.Connection, user: str, list_id: str, done: bool | None) -> list[dict]:
    if _role(db, list_id, user) is None:
        raise Failure(404, "list not found")
    rows = db.execute("SELECT entity_id, field, value FROM fields WHERE entity='tasks' AND scope_list_id=?", (list_id,))
    starred = _starred(db, user)
    tasks = [_task(i, f, i in starred) for i, f in _fold(rows).items() if not f.get("deleted")]
    if done is not None:
        tasks = [t for t in tasks if t["done"] == done]
    return sorted(tasks, key=lambda t: (t["position"], t["id"]))


def _get(db: sqlite3.Connection, user: str, task_id: str, need_write: bool) -> tuple[str, dict[str, Any]]:
    """The task's list id and fields; 404 unless it exists and the user is a member, 403 for a viewer who writes."""
    list_id = _task_list(db, task_id)
    role = _role(db, list_id, user) if list_id else None
    rows = db.execute("SELECT entity_id, field, value FROM fields WHERE entity='tasks' AND entity_id=?", (task_id,))
    f = _fold(rows).get(task_id, {})
    if list_id is None or role is None or f.get("deleted"):
        raise Failure(404, "task not found")
    if need_write and role not in WRITERS:
        raise Failure(403, "read-only in this list")
    return list_id, f


def get_task(db: sqlite3.Connection, user: str, task_id: str) -> dict:
    _, f = _get(db, user, task_id, False)
    return _task(task_id, f, task_id in _starred(db, user))


def _write(db: sqlite3.Connection, user: str, changes: list[tuple[str, str, str, Any]], now: int) -> None:
    results = write_as(db, user, changes, now)
    if bad := [r for r in results if r["status"] == "rejected"]:
        raise Failure(409, f"rejected: {bad[0]['reason']}")


def create_task(db: sqlite3.Connection, user: str, list_id: str, data: dict[str, Any], now: int) -> dict:
    role = _role(db, list_id, user)
    f = _fold(db.execute("SELECT entity_id, field, value FROM fields WHERE entity='lists' AND entity_id=?", (list_id,))).get(list_id, {})
    if role is None or f.get("deleted"):
        raise Failure(404, "list not found")
    if role not in WRITERS:
        raise Failure(403, "read-only in this list")
    parent = data.get("parentId")
    if parent is not None:
        pf = _fold(db.execute("SELECT entity_id, field, value FROM fields WHERE entity='tasks' AND entity_id=?", (parent,))).get(parent, {})
        # One level only, within the same list (like the app).
        if _task_list(db, parent) != list_id or pf.get("deleted") or pf.get("parentId") is not None:
            raise Failure(422, "parentId must be a top-level task of this list")
    sibs = [t["position"] for t in tasks_of(db, user, list_id, None) if t["parentId"] == parent]
    id_ = str(uuid.uuid4())
    fields: list[tuple[str, Any]] = [
        ("listId", list_id), ("parentId", parent), ("title", data["title"]), ("done", False),
        ("position", top_key(sibs)), ("createdBy", user), ("createdAt", iso(now)),
    ]
    fields += [(k, data[k]) for k in ("note", "dueDate", "dueTime") if data.get(k) is not None]
    fields += [(f"attrs.{k}", v) for k, v in (data.get("attrs") or {}).items()]
    _write(db, user, [("tasks", id_, k, v) for k, v in fields], now)
    return get_task(db, user, id_)


def update_task(db: sqlite3.Connection, user: str, task_id: str, data: dict[str, Any], now: int) -> dict:
    """`data` holds only the fields the client sent; None clears a field."""
    _, stored = _get(db, user, task_id, True)
    if data.get("done") and stored.get("rrule"):  # like the buttons of a reminder: only the app computes the next date
        raise Failure(409, "recurring tasks are ticked in the app")
    fields: list[tuple[str, Any]] = [(k, v) for k, v in data.items() if k not in ("attrs", "done")]
    if "done" in data:
        done = data["done"]
        fields += [("done", done), ("doneAt", iso(now) if done else None), ("doneBy", user if done else None)]
    fields += [(f"attrs.{k}", v) for k, v in (data.get("attrs") or {}).items()]
    _write(db, user, [("tasks", task_id, k, v) for k, v in fields], now)
    return get_task(db, user, task_id)


def subtask_ids(db: sqlite3.Connection, list_id: str, task_id: str) -> list[str]:
    return [r[0] for r in db.execute(
        "SELECT entity_id FROM fields WHERE entity='tasks' AND scope_list_id=? AND field='parentId' AND value=?",
        (list_id, json.dumps(task_id)))]


def delete_task(db: sqlite3.Connection, user: str, task_id: str, now: int) -> None:
    """Subtasks go with their task, like in the app."""
    list_id, _ = _get(db, user, task_id, True)
    _write(db, user, [("tasks", i, "deleted", True) for i in (task_id, *subtask_ids(db, list_id, task_id))], now)
