"""What the server does on its own every few minutes: backups, then removing what was deleted long ago."""

import asyncio
import logging
import sqlite3

from listhaven import backups, photos
from listhaven.db import connect
from listhaven.sync.events import after_commit
from listhaven.sync.purge import purge

log = logging.getLogger("listhaven")
EVERY_SECONDS = 10 * 60


def run(app) -> None:
    db = connect(app.state.db_path)
    try:
        now = app.state.now()
        try:
            if backups.due(app.state.db_path, now):
                backups.make(db, app.state.db_path, now)
                app.state.backup_failed = False
        except (OSError, sqlite3.Error) as e:
            # Nothing is removed for good without a recent backup; the admin page shows the failure.
            app.state.backup_failed = True
            log.error("no backup, is %s writable? %s", backups.folder(app.state.db_path), e)
            return
        purge(db, now)
        after_commit(app, db, None)
        photos.remove_unused(db, app.state.db_path, now)
    finally:
        db.close()


async def maintenance(app) -> None:
    while True:
        try:
            await asyncio.to_thread(run, app)
        except Exception:
            log.exception("maintenance failed")
        await asyncio.sleep(EVERY_SECONDS)
