"""REST API for integrations (described at /api/openapi.json). Writes use the same change path as the app, so devices get them live."""

import sqlite3
from typing import Annotated, Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field, StringConstraints

from listhaven.auth import current_user
from listhaven.deps import get_db, get_now
from listhaven.rest import store
from listhaven.sync.events import notify_changes

router = APIRouter(tags=["REST API"])

Title = Annotated[str, StringConstraints(min_length=1, max_length=1000)]
Date = Annotated[str, StringConstraints(pattern=r"^\d{4}-\d{2}-\d{2}$")]
Time = Annotated[str, StringConstraints(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")]
Note = Annotated[str, StringConstraints(max_length=50_000)]
Rrule = Annotated[str, StringConstraints(max_length=500)]
Attrs = dict[Annotated[str, StringConstraints(pattern=r"^[A-Za-z0-9_-]{1,40}$")], Any]


class ListOut(BaseModel):
    id: str
    name: str = Field(description="Your own name for the list if you set one, else the list's name")
    type: str
    role: Literal["owner", "editor", "viewer"]


class TaskOut(BaseModel):
    id: str
    listId: str
    title: str
    note: str | None
    done: bool
    doneAt: str | None
    dueDate: str | None
    dueTime: str | None
    rrule: str | None
    parentId: str | None
    position: str = Field(description="Fractional index; tasks of a list sort by it as plain strings")
    attrs: dict[str, Any]
    starred: bool = Field(description="Starred by you; stars are private")


class NewTask(BaseModel):
    title: Title
    note: Note | None = None
    dueDate: Date | None = None
    dueTime: Time | None = None
    parentId: str | None = Field(None, description="A top-level task of the same list")
    attrs: Attrs | None = None


class TaskPatch(BaseModel):
    """Only the fields you send change; `null` clears a field (not `title` and `done`). In `attrs`, `null` removes a key."""

    title: Title | None = None
    note: Note | None = None
    done: bool | None = None
    dueDate: Date | None = None
    dueTime: Time | None = None
    rrule: Rrule | None = None
    attrs: Attrs | None = None


def _run(fn, *args):
    try:
        return fn(*args)
    except store.Failure as e:
        raise HTTPException(e.status, e.detail) from None


@router.get("/lists")
def lists(user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)) -> list[ListOut]:
    return store.lists_of(db, user)


@router.get("/lists/{list_id}/tasks")
def list_tasks(
    list_id: str, done: bool | None = None, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)
) -> list[TaskOut]:
    return _run(store.tasks_of, db, user, list_id, done)


@router.post("/lists/{list_id}/tasks", status_code=201, dependencies=[Depends(notify_changes)])
def create_task(
    list_id: str, body: NewTask, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> TaskOut:
    """The new task goes on top, like in the app."""
    return _run(store.create_task, db, user, list_id, body.model_dump(), now)


@router.patch("/tasks/{task_id}", dependencies=[Depends(notify_changes)])
def patch_task(
    task_id: str, body: TaskPatch, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> TaskOut:
    """409 for `done: true` on a recurring task: the app computes its next date."""
    data = body.model_dump(exclude_unset=True)
    if data.get("title", "") is None or data.get("done", False) is None or data.get("attrs", {}) is None:
        raise HTTPException(422, "title, done and attrs cannot be null")
    return _run(store.update_task, db, user, task_id, data, now)


@router.delete("/tasks/{task_id}", status_code=204, dependencies=[Depends(notify_changes)])
def delete_task(task_id: str, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)):
    _run(store.delete_task, db, user, task_id, now)
    return Response(status_code=204)
