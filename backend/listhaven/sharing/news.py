"""Tells the other members of a shared list what somebody added, whom a task was given to, and who goes shopping."""

import json
import logging
import sqlite3
import threading
from collections.abc import Callable
from dataclasses import dataclass, field as default
from urllib.parse import quote

from listhaven.accounts.store import is_locked
from listhaven.reminders.push import PushSend, push_to_user, user_subs
from listhaven.reminders.store import Send, build_ntfy, field, ntfy_auth
from listhaven.sync.store import _task_list
from listhaven.sync.values import valid_https_url

log = logging.getLogger("listhaven")

QUIET_MS = 60 * 1000  # someone still typing gets one message for all of it
LONGEST_MS = 10 * 60 * 1000
SHOWN = 5
MAX_TITLE = 80  # a push message holds about 4 KB


@dataclass
class Batch:
    first: int
    last: int
    added: dict[str, None] = default(default_factory=dict)
    assigned: dict[str, None] = default(default_factory=dict)
    shopping: bool = False


class News:
    # shortcut: in memory, so a restart drops what was not sent yet; a table if anybody ever misses a message.
    def __init__(self) -> None:
        self._waiting: dict[tuple[str, str], Batch] = {}  # by list and writer
        self._lock = threading.Lock()

    def note(self, db: sqlite3.Connection, seqs: list[int], writer: str | None, now: int) -> None:
        """Remembers what `writer` just committed."""
        if writer is None:
            return
        rows = db.execute(
            """SELECT entity, entity_id, field, scope_list_id FROM fields
               WHERE seq IN (SELECT value FROM json_each(?)) AND value <> 'null'
                 AND ((entity = 'tasks' AND field IN ('listId', 'attrs.assignee')) OR (entity = 'lists' AND field = 'shoppingAt'))
                 AND (SELECT COUNT(*) FROM memberships WHERE list_id = scope_list_id) > 1 ORDER BY seq""",
            (json.dumps(seqs),),
        ).fetchall()
        with self._lock:
            for r in rows:
                batch = self._waiting.setdefault((r["scope_list_id"], writer), Batch(now, now))
                batch.last = now
                if r["entity"] == "lists":
                    batch.shopping = True
                else:
                    (batch.added if r["field"] == "listId" else batch.assigned)[r["entity_id"]] = None

    def send_due(self, db: sqlite3.Connection, now: int, send: Send, public: str | None, push: PushSend | None) -> int:
        """Returns how many people got a message."""
        with self._lock:
            due = {k: b for k, b in self._waiting.items() if b.shopping or now - b.last >= QUIET_MS or now - b.first >= LONGEST_MS}
            for key in due:
                del self._waiting[key]
        return sum(_send(db, list_id, writer, batch, send, public, push) for (list_id, writer), batch in due.items())


def _titles(db: sqlite3.Connection, ids: list[str]) -> dict:
    titles = [" ".join((field(db, "tasks", i, "title") or "").split())[:MAX_TITLE] for i in ids[:SHOWN]]
    return {"titles": titles, "more": max(0, len(ids) - SHOWN)}


def _line(titles: list[str], more: int) -> str:
    return ", ".join(titles) + (f" (+{more})" if more else "")


def _send(db: sqlite3.Connection, list_id: str, writer: str, batch: Batch, send: Send, public: str | None, push: PushSend | None) -> int:
    if field(db, "lists", list_id, "deleted"):
        return 0
    row = db.execute("SELECT display_name, handle FROM users WHERE id = ?", (writer,)).fetchone()
    who = ((row["display_name"] or row["handle"]) if row else None) or "?"

    def current(ids: dict[str, None], ok: Callable[[str], bool] = lambda i: True) -> list[str]:
        """Without what was ticked, deleted or moved away meanwhile."""
        return [i for i in ids if _task_list(db, i) == list_id and not any(field(db, "tasks", i, f) for f in ("done", "deleted", "parentId")) and ok(i)]

    count = 0
    for m in db.execute("SELECT user_id FROM memberships WHERE list_id = ? AND user_id <> ?", (list_id, writer)).fetchall():
        user, member = m["user_id"], f"{list_id}:{m['user_id']}"
        if field(db, "listMembers", member, "notify") is False or field(db, "listMembers", member, "archived") or is_locked(db, user):
            continue
        mine = current(batch.assigned, lambda i: field(db, "tasks", i, "attrs.assignee") == user)
        added = [i for i in current(batch.added) if i not in mine]
        news = [("shopping", {"titles": [], "more": 0}, f"{who} is going shopping")] if batch.shopping else []
        for kind, ids, text in (("assigned", mine, "assigned to you"), ("added", added, "added")):
            if ids:
                titles = _titles(db, ids)
                news.append((kind, titles, f"{who} {text}: {_line(**titles)}"))
        for kind, titles, text in news:
            _deliver(db, user, list_id, {"kind": kind, "who": who, **titles}, text, send, public, push)
        count += bool(news)
    return count


def _deliver(db: sqlite3.Connection, user: str, list_id: str, news: dict, text: str, send: Send, public: str | None, push: PushSend | None) -> None:
    title = (field(db, "lists", list_id, "name") or "")[:200]
    url = field(db, "userSettings", user, "ntfyUrl")
    if url is not None and valid_https_url(url):
        headers, body = build_ntfy(title, text, f"{public}/#/list/{quote(list_id, safe='')}" if public else None, [])
        try:
            send(url, headers | ntfy_auth(db, user, url), body)
        except Exception as e:  # not tried again: old news is no news
            log.warning("ntfy news failed for list %s: %s", list_id, e)
    if push:
        # The browser writes the text in its language; an older service worker shows `body`.
        push_to_user(db, user_subs(db, user), json.dumps({"title": title, "body": text, "listId": list_id, "news": news}), push)
