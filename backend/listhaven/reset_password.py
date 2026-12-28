"""For a forgotten password, run on the server: python -m listhaven.reset_password <name>

Prints a new random password and signs the account out everywhere; change it under Options afterwards.
"""

import os
import secrets
import sys

from listhaven.accounts.store import set_password
from listhaven.db import connect, migrate


def main(argv: list[str]) -> int:
    if len(argv) != 1:
        print("usage: python -m listhaven.reset_password <name>", file=sys.stderr)
        return 2
    path = os.environ.get("LISTHAVEN_DB", "data/listhaven.db")
    if not os.path.exists(path):  # connecting would create an empty one
        print(f"no database at {path} (set LISTHAVEN_DB)", file=sys.stderr)
        return 1
    db = connect(path)
    try:
        migrate(db)
        row = db.execute("SELECT id FROM users WHERE handle = ? AND password_hash IS NOT NULL", (argv[0].lower(),)).fetchone()
        if row is None:
            print(f"no account named {argv[0]}", file=sys.stderr)
            return 1
        password = secrets.token_urlsafe(9)
        set_password(db, row["id"], password)
    finally:
        db.close()
    print(f"New password for {argv[0].lower()}: {password}")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
