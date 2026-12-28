"""Options → Server: accounts, invites, password links and backups, for admins."""

import logging
import sqlite3
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, StringConstraints

from listhaven import backups
from listhaven.accounts import manage, store
from listhaven.accounts.avatar import Avatar, read_avatar, save_avatar
from listhaven.accounts.api import NewInvite, _fail, limited
from listhaven.auth import session_only_user
from listhaven.deps import get_db, get_now
from listhaven.sync.events import notify_changes

log = logging.getLogger("listhaven")
router = APIRouter()


def admin_user(user: str = Depends(session_only_user), db: sqlite3.Connection = Depends(get_db)) -> str:
    if not store.get_user(db, user)["is_admin"]:
        raise HTTPException(403, "admin only")
    return user


def _is_main(db: sqlite3.Connection, user: str) -> bool:
    return store.get_user(db, user)["is_admin"] == manage.MAIN_ADMIN


def main_admin(admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db)) -> str:
    if not _is_main(db, admin):
        raise HTTPException(403, "main admin only")
    return admin


class AdminUser(BaseModel):
    handle: str
    displayName: str
    isAdmin: bool
    createdAt: int
    lastSeenAt: int | None  # signed-in devices only
    devices: int
    locked: bool
    mayManage: bool  # by the admin who asks
    avatar: Avatar | None


class StoredBackup(BaseModel):
    name: str
    createdAt: int
    bytes: int


class ServerOverview(BaseModel):
    version: str
    databaseBytes: int
    users: list[AdminUser]
    isMainAdmin: bool
    backups: list[StoredBackup]  # empty for other admins
    backupFailed: bool
    backupKeep: int  # 0: no automatic backups
    backupHours: int


@router.get("/admin/overview")
def overview(
    request: Request, admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> ServerOverview:
    main = _is_main(db, admin)
    return ServerOverview(
        version=request.app.version,
        databaseBytes=store.database_bytes(db),
        users=[
            AdminUser(
                handle=r["handle"], displayName=r["display_name"], isAdmin=bool(r["is_admin"]), createdAt=r["created_at"], lastSeenAt=r["seen"],
                devices=r["devices"], locked=r["locked_at"] is not None, mayManage=manage.outranks(db, admin, r["id"]),
                avatar=read_avatar(r["avatar"]),
            )
            for r in store.list_users(db, now)
        ],
        isMainAdmin=main,
        backups=backups.stored(request.app.state.db_path) if main else [],
        backupFailed=request.app.state.backup_failed,
        backupKeep=backups.keep(),
        backupHours=backups.hours(),
    )


class BackupBody(BaseModel):
    password: Annotated[str, StringConstraints(max_length=1024)]


def _confirm_admin(request: Request, db: sqlite3.Connection, admin: str, password: str, now: int) -> None:
    """For what opens other people's lists, a session alone is not enough."""
    if store.check_password(db, store.get_user(db, admin)["handle"], password) != admin:
        raise _fail(request, 403, "wrong password")


class WhichBackup(BackupBody):
    name: str | None = None  # one of `backups` in the overview; without it a new one is made for the download


@router.post("/admin/backup", dependencies=[Depends(limited)])
def backup(
    body: WhichBackup, request: Request, admin: str = Depends(main_admin), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> Response:
    """The whole database, for `listhaven.restore`. Everyone's lists and password hashes are in it, so other admins do not get it."""
    _confirm_admin(request, db, admin, body.password, now)
    path = request.app.state.db_path
    if body.name is not None:
        if body.name not in {b["name"] for b in backups.stored(path)}:  # never a path from outside
            raise HTTPException(404, "backup not found")
        return FileResponse(backups.folder(path) / body.name, media_type="application/vnd.sqlite3", headers={"Cache-Control": "no-store"})
    # shortcut: the copy is built in memory, stream it from a file when databases reach hundreds of MB.
    return Response(db.serialize(), media_type="application/vnd.sqlite3", headers={"Cache-Control": "no-store"})


@router.post("/admin/invites")
def new_invite(
    admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> NewInvite:
    token, expires_at = store.create_invite(db, admin, now)
    return NewInvite(token=token, expiresAt=expires_at)


@router.post("/admin/backups", status_code=204)
def backup_now(request: Request, _: str = Depends(main_admin), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)):
    """Makes one on the server, for example before an update."""
    try:
        backups.make(db, request.app.state.db_path, now)
    except (OSError, sqlite3.Error):
        log.exception("backup failed")
        raise HTTPException(409, "the backup folder is not writable") from None
    request.app.state.backup_failed = False
    return Response(status_code=204)


class NewReset(BackupBody):
    handle: str


@router.post("/admin/password-resets", dependencies=[Depends(limited)])
def new_reset(
    body: NewReset, request: Request, admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
) -> NewInvite:
    """A link with which another account sets a new password. `password` is the admin's own."""
    _confirm_admin(request, db, admin, body.password, now)
    user_id = store.user_id_of(db, body.handle)
    if user_id is None:
        raise HTTPException(404, "account not found")
    if not manage.outranks(db, admin, user_id) or store.is_locked(db, user_id):
        raise HTTPException(409, "not allowed for this account")
    token, expires_at = store.create_reset(db, user_id, now)
    return NewInvite(token=token, expiresAt=expires_at)


@router.put("/admin/accounts/{handle}/avatar", status_code=204)
def change_avatar_of(handle: str, body: Avatar, admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db)):
    user_id = store.user_id_of(db, handle)
    if user_id is None:
        raise HTTPException(404, "account not found")
    if not manage.outranks(db, admin, user_id):
        raise HTTPException(409, "not allowed for this account")
    save_avatar(db, user_id, body)
    return Response(status_code=204)


@router.post("/admin/accounts/{action}", status_code=204, dependencies=[Depends(limited), Depends(notify_changes)])
def manage_account(
    action: manage.Action, body: NewReset, request: Request, admin: str = Depends(admin_user), db: sqlite3.Connection = Depends(get_db), now: int = Depends(get_now)
):
    """`password` is the admin's own."""
    _confirm_admin(request, db, admin, body.password, now)
    user_id = store.user_id_of(db, body.handle)
    if user_id is None:
        raise HTTPException(404, "account not found")
    try:
        manage.act(db, admin, user_id, action, now)
    except manage.NotAllowed:
        raise HTTPException(409, "not allowed for this account") from None
    log.warning("account %s: %s by %s", body.handle.lower(), action, store.get_user(db, admin)["handle"])
    return Response(status_code=204)
