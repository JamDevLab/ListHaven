"""Request-scoped dependencies: database connection and server clock."""

from collections.abc import Iterator
import sqlite3

from fastapi import Request

from listhaven.db import connect


def get_db(request: Request) -> Iterator[sqlite3.Connection]:
    db = connect(request.app.state.db_path)
    try:
        yield db
    finally:
        db.close()


def get_now(request: Request) -> int:
    """Server clock in milliseconds; injectable via create_app(now=...) for tests."""
    return request.app.state.now()
