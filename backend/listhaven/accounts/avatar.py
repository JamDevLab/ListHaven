"""The circle that stands for a person: a colour with letters, or a small picture."""

import sqlite3
from typing import Annotated, Literal, get_args

from pydantic import BaseModel, StringConstraints

from listhaven.sync.values import JPEG_DATA

Color = Literal["red", "orange", "yellow", "green", "teal", "blue", "purple", "grey"]  # as in the app's lists/tags.ts


class Avatar(BaseModel):
    color: Color
    # The app cuts to two characters; an emoji can be several code points.
    letters: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=16)] | None = None
    # Drawn by the app at 96 x 96. Other people's apps show it, so nothing but a JPEG.
    image: Annotated[str, StringConstraints(max_length=20_000, pattern=f"^{JPEG_DATA}$")] | None = None


def first_avatar(db: sqlite3.Connection) -> str:
    """For a new account: the next colour."""
    colors = get_args(Color)
    n = db.execute("SELECT COUNT(*) FROM users WHERE password_hash IS NOT NULL").fetchone()[0]
    return Avatar(color=colors[n % len(colors)]).model_dump_json(exclude_none=True)


def read_avatar(stored: str | None) -> Avatar | None:
    return Avatar.model_validate_json(stored) if stored else None


def save_avatar(db: sqlite3.Connection, user_id: str, avatar: Avatar) -> None:
    db.execute("UPDATE users SET avatar = ? WHERE id = ?", (avatar.model_dump_json(exclude_none=True), user_id))
