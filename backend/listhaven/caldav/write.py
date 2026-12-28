"""PUT and DELETE of a task."""

import uuid
from typing import Any

from starlette.responses import Response

from listhaven.caldav import mapping
from listhaven.caldav.davxml import CAL, error, plain
from listhaven.caldav.tasks import Ctx, alive, etag, find, load
from listhaven.rest.position import top_key
from listhaven.rest.store import _task, iso, subtask_ids
from listhaven.sync.events import after_commit
from listhaven.sync.store import ID_RE, _task_list, write_as


def etags(header: str) -> list[str]:
    return [p.strip().removeprefix("W/") for p in header.split(",")]


def precondition_failed(headers, current: dict | None) -> bool:
    match, none_match = headers.get("if-match"), headers.get("if-none-match")
    if match is not None and (current is None or ("*" not in etags(match) and etag(current) not in etags(match))):
        return True
    return none_match is not None and current is not None and ("*" in etags(none_match) or etag(current) in etags(none_match))


def write(ctx: Ctx, changes: dict[str, Any], *task_ids: str) -> Response | None:
    results = write_as(ctx.db, ctx.user, [("tasks", i, k, v) for i in task_ids for k, v in changes.items()], ctx.now, origin="caldav")
    after_commit(ctx.app, ctx.db, ctx.user)
    return Response(status_code=403) if any(r["status"] == "rejected" for r in results) else None


def new_etag(ctx: Ctx, task_id: str) -> str:
    return f'"{ctx.db.execute("SELECT MAX(seq) FROM fields WHERE entity=? AND entity_id=?", ("tasks", task_id)).fetchone()[0]}"'


def put(ctx: Ctx, list_id: str, name: str, body: bytes) -> Response:
    if not ctx.writable(list_id):
        return Response(status_code=403)
    name = name[:-4]
    existing = find(ctx.db, list_id, name)
    if precondition_failed(ctx.headers, existing[1] if existing else None):
        return Response(status_code=412)
    try:
        todo = mapping.parse_todo(body.decode("utf-8"))
    except (ValueError, OverflowError):  # OverflowError: a time zone shift out of the years 1 to 9999
        return error(403, "valid-calendar-data", CAL)
    shopping = ctx.lists[list_id]["type"] == "shopping"
    blank = {"title": "", "note": None, "dueDate": None, "dueTime": None, "rrule": None, "parentId": None, "done": False, "attrs": {}}
    cur = _task(existing[0], existing[1]["f"], False) if existing else blank

    want: dict[str, Any] = {"note": (todo["note"] or None) and todo["note"][:50_000], "dueDate": todo["dueDate"],
                            "dueTime": todo["dueTime"], "rrule": todo["rrule"] and todo["rrule"][:500]}
    if shopping:
        want["attrs.category"] = todo["category"]
    title = todo["title"][:1000]
    if shopping:
        # Only parse what the client changed, so an unchanged title never moves data into quantity.
        if title and (existing is None or title != mapping.summary_of(cur, True)):
            q, unit, title = mapping.parse_leading_quantity(title)
            want.update({"title": title, "attrs.quantity": q if q is None or q % 1 else int(q), "attrs.unit": unit})
    elif title:
        want["title"] = title
    if existing is None and "title" not in want:
        want["title"] = "Untitled"
    if todo["done"] != cur["done"]:
        want.update({"done": todo["done"], "doneAt": iso(todo["completedMs"] or ctx.now) if todo["done"] else None,
                     "doneBy": ctx.user if todo["done"] else None})
    all_tasks = alive(load(ctx.db, list_id)) if (todo["parentUid"] or existing is None) else {}
    task_id = existing[0] if existing else (name if ID_RE.fullmatch(name) and _task_list(ctx.db, name) is None else str(uuid.uuid4()))
    parent = cur["parentId"]
    if todo["parentUid"] is None:
        parent = None
    else:
        # shortcut: a subtask whose parent was not uploaded yet stays top-level; clients usually sync parents first.
        p = next((i for i, t in all_tasks.items() if todo["parentUid"] in (i, t["f"].get("attrs.icalUid"))), None)
        if p and p != task_id and not all_tasks[p]["f"].get("parentId") and not any(t["f"].get("parentId") == task_id for t in all_tasks.values()):
            parent = p
    want["parentId"] = parent

    changes = {k: v for k, v in want.items() if k in ("doneAt", "doneBy") or (cur["attrs"].get(k[6:]) if k.startswith("attrs.") else cur[k]) != v}
    if existing is None:
        sibs = [t["f"].get("position", "") for t in all_tasks.values() if (t["f"].get("parentId") or None) == parent]
        base = {"listId": list_id, "done": False, "position": top_key(sibs),
                "createdBy": ctx.user, "createdAt": iso(ctx.now)}
        if todo["uid"] and todo["uid"] != task_id and len(todo["uid"]) <= 200:
            base["attrs.icalUid"] = todo["uid"]
        if name != task_id:
            base["attrs.davName"] = name
        changes = {**base, **{k: v for k, v in changes.items() if v is not None}}
    if changes and (failed := write(ctx, changes, task_id)):
        return failed
    return plain(201 if existing is None else 204, {"ETag": new_etag(ctx, task_id)})


def delete(ctx: Ctx, list_id: str, name: str) -> Response:
    if not ctx.writable(list_id):
        return Response(status_code=403)
    found = find(ctx.db, list_id, name[:-4])
    if found is None:
        return Response(status_code=404)
    if precondition_failed(ctx.headers, found[1]):
        return Response(status_code=412)
    return write(ctx, {"deleted": True}, found[0], *subtask_ids(ctx.db, list_id, found[0])) or plain(204)
