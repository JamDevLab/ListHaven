import sqlite3
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from listhaven.accounts.api import DisplayName, Handle, NewPassword, SignedIn, _fail, _sign_in, limited
from listhaven.accounts.avatar import Avatar
from listhaven.auth import current_user
from listhaven.deps import get_db, get_now
from listhaven.sharing import store
from listhaven.sync.events import notify_changes

router = APIRouter()


class Member(BaseModel):
    userId: str
    handle: str
    displayName: str
    avatar: Avatar | None = None
    role: Literal["owner", "editor", "viewer"]


class RoleBody(BaseModel):
    role: Literal["owner", "editor", "viewer"]


class LinkBody(BaseModel):
    role: Literal["editor", "viewer"]
    registrations: int = Field(1, ge=0, le=20)


class NewLink(BaseModel):
    id: str
    token: str
    expiresAt: int


class Link(BaseModel):
    id: str
    role: Literal["editor", "viewer"]
    registrationsLeft: int
    expiresAt: int


class LinkInfo(BaseModel):
    listName: str
    role: Literal["editor", "viewer"]
    expiresAt: int
    canRegister: bool


class Joined(BaseModel):
    listId: str
    role: Literal["owner", "editor", "viewer"]


class JoinBody(BaseModel):
    handle: Handle
    displayName: DisplayName
    password: NewPassword


@router.get("/lists/{list_id}/members")
def list_members(list_id: str, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db)) -> list[Member]:
    return store.members(db, list_id, user)


@router.patch("/lists/{list_id}/members/{member_id}", dependencies=[Depends(notify_changes)])
def change_role(
    list_id: str, member_id: str, body: RoleBody,
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> Member:
    store.change_role(db, list_id, user, member_id, body.role, now)
    return next(m for m in store.members(db, list_id, user) if m["userId"] == member_id)


@router.delete("/lists/{list_id}/members/{member_id}", status_code=204, dependencies=[Depends(notify_changes)])
def remove_member(
    list_id: str, member_id: str,
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
):
    store.remove_member(db, list_id, user, member_id, now)


@router.post("/lists/{list_id}/invites")
def create_link(
    list_id: str, body: LinkBody,
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> NewLink:
    return store.create_link(db, list_id, user, body.role, body.registrations, now)


@router.get("/lists/{list_id}/invites")
def list_links(
    list_id: str, user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> list[Link]:
    return store.active_links(db, list_id, user, now)


@router.delete("/lists/{list_id}/invites/{invite_id}", status_code=204)
def revoke_link(
    list_id: str, invite_id: str,
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
):
    store.revoke_link(db, list_id, user, invite_id, now)


@router.get("/list-invites/{token}")
def link_info(token: str, request: Request, db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)) -> LinkInfo:
    info = store.link_info(db, token, now, request.app.state.open_registration)
    if info is None:
        raise HTTPException(404, "invite not found")
    return info


@router.post("/list-invites/{token}/accept", dependencies=[Depends(limited), Depends(notify_changes)])
def accept(
    token: str, request: Request,
    user: str = Depends(current_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> Joined:
    joined = store.accept(db, user, token, now)
    if joined is None:
        raise _fail(request, 404, "invite not found")
    return Joined(listId=joined[0], role=joined[1])


@router.post(
    "/list-invites/{token}/register", dependencies=[Depends(limited), Depends(notify_changes)],
    response_model_exclude_none=True,
)
def register(
    token: str, body: JoinBody, request: Request, response: Response,
    db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now),
) -> SignedIn:
    if not request.app.state.open_registration:
        raise HTTPException(403, "registration is closed")
    try:
        user_id = store.register(db, token, body.handle, body.displayName, body.password, now)
    except store.NoSlot:
        raise HTTPException(403, "no registrations left")
    except sqlite3.IntegrityError:
        raise HTTPException(409, "handle taken")
    if user_id is None:
        raise _fail(request, 404, "invite not found")
    return _sign_in(request, response, db, user_id, now)
