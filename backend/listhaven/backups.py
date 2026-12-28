"""Copies of the database that the server makes itself, in a folder of its own; `listhaven.restore` puts one back.

shortcut: not encrypted, because the database next to them is not either; add a password when they go to another place.
"""

import os
import re
import sqlite3
import threading
from datetime import datetime, timezone
from pathlib import Path

from listhaven import photos

NAME = re.compile(r"listhaven-(\d{8}-\d{6})\.db")
STAMP = "%Y%m%d-%H%M%S"
_one_at_a_time = threading.Lock()


def _number(name: str, default: int, least: int) -> int:
    try:
        return max(least, int(os.environ.get(name, "").strip() or default))
    except ValueError:
        return default


def keep() -> int:
    """How many stay; 0 turns the automatic backups off."""
    return _number("LISTHAVEN_BACKUP_KEEP", 30, 0)


def hours() -> int:
    return _number("LISTHAVEN_BACKUP_HOURS", 24, 1)


def folder(db_path: str) -> Path:
    return Path(os.environ.get("LISTHAVEN_BACKUP_DIR", "").strip() or Path(db_path).parent / "backups")


def stored(db_path: str) -> list[dict]:
    """Newest first: name, createdAt (ms), bytes."""
    try:
        files = [(f, m) for f in folder(db_path).iterdir() if (m := NAME.fullmatch(f.name))]
        return sorted(
            ({"name": f.name, "bytes": f.stat().st_size,
              "createdAt": int(datetime.strptime(m[1], STAMP).replace(tzinfo=timezone.utc).timestamp() * 1000)} for f, m in files),
            key=lambda b: b["name"], reverse=True,
        )
    except OSError:
        return []


def make(db: sqlite3.Connection, db_path: str, now: int) -> None:
    with _one_at_a_time:
        _make(db, db_path, now)


def _make(db: sqlite3.Connection, db_path: str, now: int) -> None:
    target = folder(db_path)
    target.mkdir(mode=0o700, parents=True, exist_ok=True)
    # Under another name until it is complete, so a crash leaves nothing that looks like a backup.
    part = target / "unfinished.tmp"
    part.unlink(missing_ok=True)
    copy = sqlite3.connect(part)
    try:
        db.backup(copy)
        copy.execute("PRAGMA journal_mode=DELETE")  # one file, without the -wal beside it
    finally:
        copy.close()
    part.replace(target / f"listhaven-{datetime.fromtimestamp(now / 1000, timezone.utc).strftime(STAMP)}.db")
    for old in stored(db_path)[keep():] if keep() else []:
        (target / old["name"]).unlink(missing_ok=True)
    photos.back_up(db, db_path, target / "photos", now, min(b["createdAt"] for b in stored(db_path)))


def due(db_path: str, now: int) -> bool:
    newest = next(iter(stored(db_path)), None)
    # abs: a clock that was wrong once must not stop the backups until that date.
    return keep() > 0 and (newest is None or abs(now - newest["createdAt"]) >= hours() * 3600 * 1000)
