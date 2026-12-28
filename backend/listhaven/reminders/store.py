"""Reminder scheduler, ntfy and webhook delivery and action tokens (spec: phase-6-reminders "Reminders")."""

import base64
import json
import logging
import os
import secrets
import sqlite3
from collections.abc import Callable
from datetime import datetime, timezone
from urllib.parse import quote, urlsplit

from listhaven.accounts.store import is_locked, sha256
from listhaven.reminders.push import PushSend, push_to_user, transient, user_subs
from listhaven.sync.hlc import hlc_ms
from listhaven.sync.store import _role, _task_list, write_server_fields_tx
from listhaven.sync.values import valid_https_url

log = logging.getLogger("listhaven")

TOKEN_MS = 7 * 24 * 3600 * 1000
DAY_MS = 24 * 3600 * 1000
REPEAT_WINDOW_MS = 3600 * 1000  # a repeat missed for longer waits for the next day
WRITE_GRACE_MS = 60 * 1000
LATER_MS = 3600 * 1000
MAX_TRIES = 10  # one per minute: long enough for a router restart
NTFY, WEBHOOK = "ntfy", "webhook"  # in `reminders_sent.pending`, next to push endpoints

# send(url, headers, body): POSTs and raises on failure.
Send = Callable[[str, dict[str, str], bytes], None]


def public_url() -> str | None:
    return os.environ.get("LISTHAVEN_PUBLIC_URL", "").strip().rstrip("/") or None


def field(db: sqlite3.Connection, entity: str, id_: str, name: str):
    row = db.execute("SELECT value FROM fields WHERE entity=? AND entity_id=? AND field=?", (entity, id_, name)).fetchone()
    return json.loads(row["value"]) if row else None


def _header(text: str) -> str:
    """HTTP headers are latin-1; ntfy reads RFC 2047 for anything else."""
    text = " ".join(text.split())
    if text.isascii():
        return text
    return "=?UTF-8?B?" + base64.b64encode(text.encode()).decode() + "?="


def create_action_token(db: sqlite3.Connection, reminder_id: str, user: str, now: int) -> str:
    token = secrets.token_urlsafe(32)
    db.execute(
        "INSERT INTO action_tokens (token_hash, reminder_id, user_id, expires_at) VALUES (?, ?, ?, ?)",
        (sha256(token), reminder_id, user, now + TOKEN_MS),
    )
    return token


def origin_of(url: str) -> str:
    return "https://" + urlsplit(url).netloc.rpartition("@")[2].lower()


def ntfy_auth(db: sqlite3.Connection, user: str, url: str) -> dict[str, str]:
    """The Authorization header for the user's topic, if its server has one."""
    row = db.execute("SELECT header FROM ntfy_auth WHERE user_id=? AND origin=?", (user, origin_of(url))).fetchone()
    return {"Authorization": row["header"]} if row else {}


def build_ntfy(title: str, body: str, click: str | None, actions: list[tuple[str, str]]) -> tuple[dict[str, str], bytes]:
    headers = {"Title": _header(title) or "ListHaven"}
    if click:
        headers["Click"] = click
    if actions:
        headers["Actions"] = "; ".join(f"http, {label}, {url}, method=POST, clear=true" for label, url in actions)
    return headers, body.encode()


def build_webhook(title: str, message: str, **more) -> tuple[dict[str, str], bytes]:
    """`title` and `message` (never empty) are what Gotify reads, so its address works without anything in between."""
    return {"Content-Type": "application/json"}, json.dumps({"title": title, "message": message or "ListHaven", **more}).encode()


def _deliver(db: sqlite3.Connection, now: int, send: Send, push: PushSend | None, base: str | None, rid: str, task_id: str, user: str, list_id: str, only: list[str] | None) -> list[str]:
    """Sends to every target of the user, or to those in `only`. Returns the targets worth another try."""
    ntfy = field(db, "userSettings", user, "ntfyUrl")
    ntfy = ntfy if ntfy is not None and valid_https_url(ntfy) and (only is None or NTFY in only) else None
    hook = field(db, "userSettings", user, "reminderWebhookUrl")
    hook = hook if hook is not None and valid_https_url(hook) and (only is None or WEBHOOK in only) else None
    subs = [s for s in user_subs(db, user) if only is None or s["endpoint"] in only] if push else []
    if ntfy is None and hook is None and not subs:
        return []
    failed: list[str] = []
    title = field(db, "tasks", task_id, "title") or ""
    name = field(db, "lists", list_id, "name") or ""
    # One token serves all channels. Push may use a relative link (the service worker is on the same origin); the others need the public address.
    token = create_action_token(db, rid, user, now) if (base or subs) else None
    recurring = bool(field(db, "tasks", task_id, "rrule"))  # a recurring task's next date is computed by the app only
    click = f"{base}/#/list/{quote(list_id, safe='')}/task/{quote(task_id, safe='')}" if base else None

    def post(target: str, url: str, headers: dict[str, str], body: bytes) -> None:
        try:
            send(url, headers, body)
        except Exception as e:  # network trouble must not stop the loop
            log.warning("%s delivery failed for %s: %s", target, rid, e)
            if transient(e):
                failed.append(target)

    if ntfy is not None:
        actions: list[tuple[str, str]] = []
        if base and token:
            link = f"{base}/api/v1/reminders/action/{token}"
            if not recurring:
                actions.append(("Done", f"{link}?do=done"))
            actions.append(("Later", f"{link}?do=later"))
        headers, body = build_ntfy(title, name, click, actions)
        post(NTFY, ntfy, headers | ntfy_auth(db, user, ntfy), body)
    if hook is not None:
        link = f"{base}/api/v1/reminders/action/{token}" if base else None
        post(WEBHOOK, hook, *build_webhook(
            title, name, taskId=task_id, listId=list_id, url=click,
            doneUrl=f"{link}?do=done" if link and not recurring else None, laterUrl=f"{link}?do=later" if link else None,
        ))
    if subs and push and token:
        link = f"{base or ''}/api/v1/reminders/action/{token}"
        payload = {
            "title": title[:200], "body": name[:200], "taskId": task_id, "listId": list_id,
            "actions": ([] if recurring else [{"action": "done", "url": f"{link}?do=done"}]) + [{"action": "later", "url": f"{link}?do=later"}],
        }
        failed += push_to_user(db, subs, json.dumps(payload), push)
    return failed


def send_due_reminders(db: sqlite3.Connection, now: int, send: Send, public: str | None = None, push: PushSend | None = None) -> int:
    """Delivers every due reminder to ntfy, the webhook and Web Push, and again each day until the task is done; after network
    trouble the missed targets are tried again on the next runs. Returns how many were handled (or had no target)."""
    base = public.rstrip("/") if public else None
    fired = 0
    rows = db.execute("SELECT entity_id, value, hlc FROM fields WHERE entity='reminders' AND field='remindAt'").fetchall()
    for r in rows:
        remind_at = json.loads(r["value"])
        rid = r["entity_id"]
        if not isinstance(remind_at, int) or not 0 <= remind_at <= now:  # an older version stored any number
            continue
        # shortcut: repeats come every 24 hours, so an hour off after a clock change; needs the user's time zone to be exact.
        ring_at = now - (now - remind_at) % DAY_MS
        if ring_at > remind_at and now - ring_at > REPEAT_WINDOW_MS:
            continue
        if ring_at < hlc_ms(r["hlc"]) - WRITE_GRACE_MS:  # it was already past when the date was set
            continue
        sent = db.execute("SELECT pending, tries FROM reminders_sent WHERE reminder_id=? AND remind_at=?", (rid, ring_at)).fetchone()
        if sent and sent["pending"] is None:
            continue
        task_id, user = rid.split(":")
        list_id = _task_list(db, task_id)
        if (
            field(db, "reminders", rid, "deleted") or list_id is None or field(db, "tasks", task_id, "done")
            or field(db, "tasks", task_id, "deleted") or _role(db, list_id, user) is None
            or is_locked(db, user)
        ):
            continue
        # Marked before sending: a crash loses one notification rather than repeating it every minute.
        db.execute(
            "INSERT INTO reminders_sent (reminder_id, remind_at) VALUES (?, ?) "
            "ON CONFLICT DO UPDATE SET pending=NULL, tries=tries+1", (rid, ring_at))
        db.execute("DELETE FROM reminders_sent WHERE reminder_id=? AND remind_at<>?", (rid, ring_at))
        failed = _deliver(db, now, send, push, base, rid, task_id, user, list_id, json.loads(sent["pending"]) if sent else None)
        if failed and (sent["tries"] + 1 if sent else 1) < MAX_TRIES:
            db.execute("UPDATE reminders_sent SET pending=? WHERE reminder_id=? AND remind_at=?", (json.dumps(failed), rid, ring_at))
        fired += 1
    db.execute("DELETE FROM action_tokens WHERE expires_at < ?", (now,))
    return fired


class ActionError(Exception):
    def __init__(self, status: int, detail: str):
        self.status, self.detail = status, detail


def run_action(db: sqlite3.Connection, token: str, do: str, now: int) -> None:
    row = db.execute(
        "SELECT reminder_id, user_id, expires_at FROM action_tokens WHERE token_hash=?", (sha256(token),)
    ).fetchone()
    if row is None or row["expires_at"] < now:
        raise ActionError(404, "unknown or expired link")
    rid, user = row["reminder_id"], row["user_id"]
    task_id = rid.split(":")[0]
    list_id = _task_list(db, task_id)
    role = _role(db, list_id, user) if list_id else None
    if list_id is None or role is None or field(db, "tasks", task_id, "deleted"):
        raise ActionError(404, "task not available")
    if do == "later":
        write_server_fields_tx(db, [("reminders", rid, "remindAt", now + LATER_MS, None, user)], now)
        return
    if role == "viewer":
        raise ActionError(403, "read-only")
    if field(db, "tasks", task_id, "rrule"):
        raise ActionError(409, "recurring tasks are ticked in the app")
    done_at = datetime.fromtimestamp(now / 1000, timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.%f")[:-3] + "Z"
    write_server_fields_tx(
        db,
        [("tasks", task_id, f, v, list_id, None) for f, v in (("done", True), ("doneAt", done_at), ("doneBy", user))],
        now,
    )
