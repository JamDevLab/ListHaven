"""Puts a backup back in place, with the server stopped: python -m listhaven.restore <backup.db>

The database it replaces is kept next to it as <name>.before-restore.
"""

import os
import sqlite3
import sys
from pathlib import Path

from listhaven import backups, photos
from listhaven.db import connect, migrate
from listhaven.sync.store import max_seq

# Devices only ask for changes after the last seq they saw. The restored database would hand out seqs again that
# they already passed, and they would never see those changes; so it goes on far above anything handed out before.
GAP = 10**9


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: python -m listhaven.restore <backup.db>", file=sys.stderr)
        return 2
    path = os.environ.get("LISTHAVEN_DB", "data/listhaven.db")
    try:
        # immutable: a backup of a WAL database can otherwise not be opened from a read-only folder.
        backup = sqlite3.connect(f"file:{os.path.abspath(argv[0])}?mode=ro&immutable=1", uri=True)
        ok = backup.execute("PRAGMA integrity_check").fetchone()[0] == "ok"
        backup.execute("SELECT 1 FROM users, fields LIMIT 1")
    except sqlite3.Error as e:
        print(f"{argv[0]} is not a ListHaven backup: {e}", file=sys.stderr)
        return 1
    if not ok:
        print(f"{argv[0]} is damaged", file=sys.stderr)
        return 1
    seq = 0
    if os.path.exists(path):
        old = connect(path)
        migrate(old)
        seq = max_seq(old)
        kept = sqlite3.connect(path + ".before-restore")
        old.backup(kept)
        kept.close()
        old.close()
    db = connect(path)
    backup.backup(db)
    migrate(db)
    # A departure from no list: nobody receives it, it only holds the number.
    db.execute("INSERT INTO departures (seq, list_id, entity_id) VALUES (?, '', '')", (max(seq, max_seq(db)) + GAP,))
    missing = photos.restore(db, path, [Path(argv[0]).resolve().parent / "photos", backups.folder(path) / "photos"])
    if missing:
        print(f"{missing} photos are not in the backup folder; only their previews are left", file=sys.stderr)
    db.close()
    backup.close()
    print(f"Restored {argv[0]} to {path}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
