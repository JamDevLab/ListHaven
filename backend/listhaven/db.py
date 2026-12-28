"""SQLite connection and numbered migrations (no ORM)."""

import sqlite3
from pathlib import Path

MIGRATIONS = Path(__file__).parent / "migrations"


class Connection(sqlite3.Connection):
    """Remembers the seqs written through it (sync.store._next_seq) until `after_commit` hands them on."""

    def __init__(self, *args, **kwargs) -> None:
        super().__init__(*args, **kwargs)
        self.written: list[int] = []


def connect(path: str) -> Connection:
    # Autocommit mode: transactions are explicit (BEGIN IMMEDIATE) where needed.
    # check_same_thread=False because FastAPI runs a request's dependencies and handler in different worker threads.
    db = sqlite3.connect(path, isolation_level=None, check_same_thread=False, factory=Connection)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA journal_mode=WAL")
    db.execute("PRAGMA busy_timeout=5000")
    db.execute("PRAGMA secure_delete=ON")  # deleted text is overwritten in the file, not only unlinked
    return db


def migrate(db: sqlite3.Connection) -> None:
    """Applies migrations/NNNN-name.sql in order; PRAGMA user_version records the last one."""
    version = db.execute("PRAGMA user_version").fetchone()[0]
    for f in sorted(MIGRATIONS.glob("*.sql")):
        number = int(f.name.split("-")[0])
        if number > version:
            db.executescript(f"BEGIN;\n{f.read_text()}\nPRAGMA user_version={number};\nCOMMIT;")
