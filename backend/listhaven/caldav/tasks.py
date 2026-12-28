"""The tasks of a list as CalDAV resources: reading, names, ETags and the iCalendar text."""

import json
import sqlite3
from typing import Any
from urllib.parse import quote

from listhaven.caldav import mapping
from listhaven.rest.store import _task, lists_of
from listhaven.sync.store import ID_RE, WRITERS


class Ctx:
    def __init__(self, app, db: sqlite3.Connection, user: str, read_only: bool, now: int, headers) -> None:
        self.app, self.db, self.user, self.read_only, self.now, self.headers = app, db, user, read_only, now, headers
        self.lists = {x["id"]: x for x in lists_of(db, user)}

    def writable(self, list_id: str) -> bool:
        return not self.read_only and self.lists[list_id]["role"] in WRITERS

    def href(self, *parts: str, base: str = "/dav/") -> str:
        return base + "".join(quote(p, safe="@-_.~") + "/" for p in parts)

    def task_href(self, list_id: str, name: str) -> str:
        return self.href("calendars", self.user, list_id)[:-1] + "/" + quote(name, safe="@-_.~") + ".ics"


def load(db: sqlite3.Connection, list_id: str, ids: list[str] | None = None) -> dict[str, dict]:
    """Task id -> {f: folded fields, seq: newest seq, mod: newest HLC time in ms} for a list (or some of its tasks)."""
    out: dict[str, dict] = {}
    for chunk in ([None] if ids is None else [ids[i : i + 500] for i in range(0, len(ids), 500)]):
        sql = "SELECT entity_id, field, value, hlc, seq FROM fields WHERE entity='tasks' AND scope_list_id=?"
        args: list[Any] = [list_id]
        if chunk is not None:
            sql += f" AND entity_id IN ({','.join('?' * len(chunk))})"
            args += chunk
        for r in db.execute(sql, args):
            t = out.setdefault(r["entity_id"], {"f": {}, "seq": 0, "mod": 0})
            t["f"][r["field"]] = json.loads(r["value"])
            t["seq"] = max(t["seq"], r["seq"])
            t["mod"] = max(t["mod"], int(r["hlc"].split(":")[0]))
    return out


def alive(recs: dict[str, dict]) -> dict[str, dict]:
    return {i: t for i, t in recs.items() if not t["f"].get("deleted") and t["f"].get("listId")}


def name_of(i: str, t: dict) -> str:
    return t["f"].get("attrs.davName") or i


def etag(t: dict) -> str:
    return f'"{t["seq"]}"'


def list_seq(db: sqlite3.Connection, list_id: str) -> int:
    return db.execute(
        "SELECT MAX((SELECT COALESCE(MAX(seq), 0) FROM fields WHERE scope_list_id=?),"
        " (SELECT COALESCE(MAX(seq), 0) FROM departures WHERE list_id=?))", (list_id, list_id)).fetchone()[0]


def find(db: sqlite3.Connection, list_id: str, name: str) -> tuple[str, dict] | None:
    """The live task with this resource name: its id, or the name a client chose (attrs.davName)."""
    candidates = [name] if ID_RE.fullmatch(name) else []
    candidates += [r[0] for r in db.execute(
        "SELECT entity_id FROM fields WHERE entity='tasks' AND scope_list_id=? AND field='attrs.davName' AND value=?",
        (list_id, json.dumps(name)))]
    recs = alive(load(db, list_id, candidates)) if candidates else {}
    return next(((i, recs[i]) for i in candidates if i in recs), None)


def render(db: sqlite3.Connection, list_id: str, shopping: bool, i: str, t: dict, uids: dict[str, str] | None = None) -> str:
    view = _task(i, t["f"], False)
    parent = view["parentId"]
    if parent and uids is not None:
        parent_uid = uids.get(parent, parent)
    elif parent:
        row = db.execute("SELECT value FROM fields WHERE entity='tasks' AND entity_id=? AND field='attrs.icalUid'", (parent,)).fetchone()
        parent_uid = json.loads(row[0]) if row else parent
    else:
        parent_uid = None
    created = mapping.iso_to_ms(t["f"]["createdAt"]) if t["f"].get("createdAt") else t["mod"]
    return mapping.to_ical(view, t["f"].get("attrs.icalUid") or i, parent_uid, created, t["mod"], shopping)


def uid_map(recs: dict[str, dict]) -> dict[str, str]:
    return {i: t["f"].get("attrs.icalUid") or i for i, t in recs.items()}


def departed_name(db: sqlite3.Connection, task_id: str) -> str:
    row = db.execute("SELECT value FROM fields WHERE entity='tasks' AND entity_id=? AND field='attrs.davName'", (task_id,)).fetchone()
    return json.loads(row[0]) if row else task_id
