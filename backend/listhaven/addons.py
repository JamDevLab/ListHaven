"""Add-ons: Python packages in the entry point group `listhaven.addons`, loaded at start.

An add-on is a callable `setup(ctx)`. The context offers:
  ctx.name                  the entry point name (also the origin id of the add-on's changes)
  ctx.on_change(callback)   callback(changes) after every commit; runs on a worker thread, errors are logged
  ctx.write(user_id, changes)  changes [{entity, id, field, value}] through the sync path as that user
  ctx.connect()             a new SQLite connection to the server database (close it)
Each change passed to callbacks: {entity, id, field, value, hlc, origin, listId, scopeUserId, userId};
`userId` is the writer (None for server-originated changes), `listId` / `scopeUserId` say who may see it.
"""

import json
import logging
import re
import sqlite3
from collections.abc import Callable
from concurrent.futures import ThreadPoolExecutor
from importlib.metadata import entry_points

from fastapi import APIRouter, Depends, FastAPI, Request
from pydantic import BaseModel

from listhaven.auth import current_user
from listhaven.db import connect
from listhaven.sync.store import write_as

log = logging.getLogger("listhaven")
GROUP = "listhaven.addons"

Callback = Callable[[list[dict]], None]


def changes_at(db: sqlite3.Connection, seqs: list[int], writer: str | None) -> list[dict]:
    rows = db.execute(
        "SELECT entity, entity_id, field, value, hlc, scope_list_id, scope_user_id FROM fields"
        " WHERE seq IN (SELECT value FROM json_each(?)) ORDER BY seq", (json.dumps(seqs),)
    ).fetchall()
    return [
        {"entity": r["entity"], "id": r["entity_id"], "field": r["field"], "value": json.loads(r["value"]), "hlc": r["hlc"],
         "origin": r["hlc"].split(":")[2], "listId": r["scope_list_id"], "scopeUserId": r["scope_user_id"], "userId": writer}
        for r in rows
    ]


class Context:
    def __init__(self, manager: "Addons", name: str):
        self.name = name
        self._manager = manager

    def on_change(self, callback: Callback) -> None:
        self._manager.callbacks.append((self.name, callback))

    def connect(self) -> sqlite3.Connection:
        return connect(self._manager.app.state.db_path)

    def write(self, user_id: str, changes: list[dict]) -> list[dict]:
        from listhaven.sync.events import after_commit  # events imports this module's manager type indirectly

        app = self._manager.app
        origin = re.sub(r"[^a-z0-9-]", "-", self.name.lower())[:64] or "addon"
        db = self.connect()
        try:
            results = write_as(db, user_id, [(c["entity"], c["id"], c["field"], c["value"]) for c in changes], app.state.now(), origin)
            after_commit(app, db, user_id)
            return results
        finally:
            db.close()


class Addons:
    def __init__(self, app: FastAPI):
        self.app = app
        self.loaded: list[dict] = []
        self.callbacks: list[tuple[str, Callback]] = []
        self._pool = ThreadPoolExecutor(max_workers=1, thread_name_prefix="addons")  # one worker keeps change order

    def load(self) -> None:
        for ep in entry_points(group=GROUP):
            try:
                ep.load()(Context(self, ep.name))
            except Exception:
                log.exception("add-on %s failed to load, skipped", ep.name)
                self.callbacks = [c for c in self.callbacks if c[0] != ep.name]
                continue
            self.loaded.append({"name": ep.name, "version": getattr(getattr(ep, "dist", None), "version", None)})
            log.info("add-on loaded: %s", ep.name)

    def dispatch(self, db: sqlite3.Connection, seqs: list[int], writer: str | None) -> None:
        """Queues the changes with these seqs for the callbacks; returns at once."""
        if self.callbacks:
            changes = changes_at(db, seqs, writer)
            self._pool.submit(self._run, changes)

    def _run(self, changes: list[dict]) -> None:
        for name, callback in self.callbacks:
            try:
                callback(changes)
            except Exception:
                log.exception("add-on %s failed on a change", name)

    def flush(self) -> None:
        """Waits for queued callbacks (tests)."""
        self._pool.submit(lambda: None).result()


class AddonInfo(BaseModel):
    name: str
    version: str | None


router = APIRouter()


@router.get("/addons")
def list_addons(request: Request, user: str = Depends(current_user)) -> list[AddonInfo]:
    return request.app.state.addons.loaded
