"""Photos of tasks: large pictures as files in a folder of their own, checked but never decoded here (ADR 0006)."""

import os
import secrets
import shutil
import sqlite3
from pathlib import Path

from fastapi import APIRouter, Body, Depends, HTTPException, Request
from fastapi.responses import FileResponse

from listhaven.auth import current_user
from listhaven.deps import get_db
from listhaven.sharing.store import tx
from listhaven.sync.store import WRITERS, _role

MAX_BYTES = 1536 * 1024
MAX_SIDE = 4096
KEEP_UNUSED_MS = 24 * 3600 * 1000  # a removed photo can come back with "Undo"
KEEP_STRAY_MS = 90 * 24 * 3600 * 1000  # files the database does not know, e.g. after a backup was restored
HEADERS = {
    "content-security-policy": "default-src 'none'; sandbox",
    "x-content-type-options": "nosniff",
    "content-disposition": "attachment",
    # The app keeps photos itself, within the limit set there.
    "cache-control": "private, no-store",
}
# The photos the tasks of each list refer to.
USED = "SELECT scope_list_id, json_extract(value, '$.id') FROM fields WHERE entity = 'tasks' AND field = 'attrs.photo' AND value != 'null'"

router = APIRouter()


def folder(db_path: str) -> Path:
    return Path(db_path).parent / "photos"


def quota() -> int:
    """Bytes per account; 0: no photos."""
    try:
        return max(0, int(os.environ.get("LISTHAVEN_PHOTO_QUOTA_MB", "").strip() or 500)) * 1_000_000
    except ValueError:
        return 500 * 1_000_000


def jpeg_size(data: bytes) -> tuple[int, int] | None:
    """Width and height from the header; None when this is no JPEG."""
    if data[:2] != b"\xff\xd8":
        return None
    at = 2
    while at + 9 <= len(data) and data[at] == 0xFF:
        kind = data[at + 1]
        if kind == 0xFF:  # fill byte
            at += 1
            continue
        if 0xC0 <= kind <= 0xCF and kind not in (0xC4, 0xC8, 0xCC):  # start of frame
            return int.from_bytes(data[at + 7 : at + 9]), int.from_bytes(data[at + 5 : at + 7])
        at += 2 + int.from_bytes(data[at + 2 : at + 4])
    return None


@router.post("/lists/{list_id}/photos/{photo_id}", status_code=204)
def upload(
    request: Request, list_id: str, photo_id: str, data: bytes = Body(media_type="image/jpeg"),
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db),
) -> None:
    size = jpeg_size(data)
    if len(data) > MAX_BYTES or size is None or not all(0 < side <= MAX_SIDE for side in size):
        raise HTTPException(422, "not a JPEG, or too large")
    path = None
    try:
        with tx(db):
            if _role(db, list_id, user) not in WRITERS:
                raise HTTPException(403, "no write access")
            if db.execute(f"{USED} AND scope_list_id = ? AND json_extract(value, '$.id') = ?", (list_id, photo_id)).fetchone() is None:
                raise HTTPException(409, "no task has this photo")
            if db.execute("SELECT 1 FROM photos WHERE list_id = ? AND id = ?", (list_id, photo_id)).fetchone():
                return  # sent twice; a stored photo never changes
            used = db.execute("SELECT COALESCE(SUM(bytes), 0) FROM photos WHERE user_id = ?", (user,)).fetchone()[0]
            if used + len(data) > quota():
                raise HTTPException(507, "storage full")
            path = folder(request.app.state.db_path) / f"{secrets.token_hex(16)}.jpg"
            path.parent.mkdir(mode=0o700, exist_ok=True)
            path.write_bytes(data)
            db.execute(
                "INSERT INTO photos (list_id, id, file, user_id, bytes) VALUES (?, ?, ?, ?, ?)", (list_id, photo_id, path.name, user, len(data))
            )
    except BaseException:
        if path:
            path.unlink(missing_ok=True)
        raise


@router.get("/lists/{list_id}/photos/{photo_id}")
def download(
    request: Request, list_id: str, photo_id: str, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)
) -> FileResponse:
    row = None
    if _role(db, list_id, user) is not None:
        row = db.execute("SELECT file FROM photos WHERE list_id = ? AND id = ?", (list_id, photo_id)).fetchone()
    path = row and folder(request.app.state.db_path) / row["file"]
    if not path or not path.is_file():
        raise HTTPException(404, "no such photo")  # strangers get the same answer
    return FileResponse(path, media_type="image/jpeg", headers=HEADERS)


def remove_unused(db: sqlite3.Connection, db_path: str, now: int) -> None:
    """Deletes photos no task has had for a day: replaced or removed ones, and those of tasks and lists that are gone for good."""
    with tx(db):
        db.execute(f"UPDATE photos SET unused_since = NULL WHERE unused_since IS NOT NULL AND (list_id, id) IN ({USED})")
        db.execute(f"UPDATE photos SET unused_since = ? WHERE unused_since IS NULL AND (list_id, id) NOT IN ({USED})", (now,))
        gone = db.execute("DELETE FROM photos WHERE unused_since <= ? RETURNING file", (now - KEEP_UNUSED_MS,)).fetchall()
    for row in gone:
        (folder(db_path) / row["file"]).unlink(missing_ok=True)
    known = {row["file"] for row in db.execute("SELECT file FROM photos")}
    for file in folder(db_path).glob("*.jpg"):
        if file.name not in known and file.stat().st_mtime * 1000 < now - KEEP_STRAY_MS:
            file.unlink(missing_ok=True)


def back_up(db: sqlite3.Connection, db_path: str, target: Path, now: int, oldest: int) -> None:
    """Photos never change, so all database backups share one copy of each. A copy stays while a backup may need it:
    its file time is the last backup that had the photo, `oldest` the time of the oldest backup kept."""
    files = [row["file"] for row in db.execute("SELECT file FROM photos")]
    if files:
        target.mkdir(mode=0o700, exist_ok=True)
    for name in files:
        source, copy = folder(db_path) / name, target / name
        if not copy.exists() and source.exists():
            part = target / "unfinished.tmp"
            shutil.copyfile(source, part)
            part.replace(copy)
        if copy.exists():
            os.utime(copy, (now / 1000, now / 1000))
    for copy in target.glob("*.jpg"):
        if copy.stat().st_mtime * 1000 < oldest - 1000:
            copy.unlink(missing_ok=True)


def restore(db: sqlite3.Connection, db_path: str, sources: list[Path]) -> int:
    """Brings back the photos the restored database knows; returns how many are missing."""
    missing = 0
    for row in db.execute("SELECT file FROM photos"):
        target = folder(db_path) / row["file"]
        source = next((s / row["file"] for s in sources if (s / row["file"]).is_file()), None)
        if target.exists():
            continue
        if source is None:
            missing += 1
            continue
        target.parent.mkdir(mode=0o700, exist_ok=True)
        shutil.copyfile(source, target)
    return missing
