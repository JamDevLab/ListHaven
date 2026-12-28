import json
import sqlite3
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field

from listhaven.auth import current_user
from listhaven.deps import get_db, get_now
from listhaven.sync.events import notify_changes
from listhaven.sync.store import _role, pull_changes, push_changes

MAX_CHANGES = 1000


class PushRequest(BaseModel):
    # Items stay untyped on purpose: a malformed change is rejected on its own, not by a 422 for the batch.
    changes: list[Any] = Field(max_length=MAX_CHANGES)


class PushResult(BaseModel):
    status: Literal["accepted", "ignored", "rejected"]
    reason: str | None = None


class PushResponse(BaseModel):
    results: list[PushResult]
    now: int  # server clock (ms): a device whose clock runs ahead stamps its changes anew with it


class FieldChange(BaseModel):
    entity: str
    id: str
    field: str
    value: Any
    hlc: str


class PullResponse(BaseModel):
    changes: list[FieldChange]
    cursor: int
    more: bool


router = APIRouter(prefix="/sync")


@router.post("/push", dependencies=[Depends(notify_changes)])
def push(
    body: PushRequest,
    db: sqlite3.Connection = Depends(get_db),
    user: str = Depends(current_user),
    now: int = Depends(get_now),
) -> PushResponse:
    return PushResponse(results=push_changes(db, user, body.changes, now), now=now)


@router.get("/pull")
def pull(
    since: int = Query(0, ge=0),
    limit: int = Query(500, ge=1, le=1000),
    list: str | None = Query(None),
    db: sqlite3.Connection = Depends(get_db),
    user: str = Depends(current_user),
) -> PullResponse:
    if list is not None and _role(db, list, user) is None:
        raise HTTPException(403, "not a member of this list")
    rows, cursor, more = pull_changes(db, user, since, limit, list)
    changes = [
        FieldChange(entity=r["entity"], id=r["entity_id"], field=r["field"], value=json.loads(r["value"]), hlc=r["hlc"])
        for r in rows
    ]
    return PullResponse(changes=changes, cursor=cursor, more=more)
