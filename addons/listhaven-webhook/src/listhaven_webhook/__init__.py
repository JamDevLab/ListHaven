"""Webhook add-on: every account can set `webhookUrl` (https only) in the options; the changes of the lists it
is a member of are POSTed there as JSON: {"changes": [{entity, id, field, value, hlc, origin, listId, userId}]}."""

import json
import logging
from urllib.parse import urlsplit

from listhaven.outgoing import send_http

log = logging.getLogger("listhaven.webhook")
TIMEOUT_SECONDS = 5


def post(url: str, body: bytes) -> None:
    send_http(url, {"Content-Type": "application/json"}, body, TIMEOUT_SECONDS)


def _valid(url) -> bool:
    return isinstance(url, str) and urlsplit(url).scheme == "https" and bool(urlsplit(url).hostname)


def deliver(connect, changes: list[dict]) -> None:
    db = connect()
    try:
        hooks = db.execute(
            "SELECT scope_user_id AS user_id, value FROM fields WHERE entity='userSettings' AND field='webhookUrl'"
            " AND scope_user_id NOT IN (SELECT id FROM users WHERE locked_at IS NOT NULL)"
        ).fetchall()
        for hook in hooks:
            url = json.loads(hook["value"])
            if not _valid(url):
                continue
            lists = {r["list_id"] for r in db.execute("SELECT list_id FROM memberships WHERE user_id=?", (hook["user_id"],))}
            mine = [c for c in changes if c["listId"] in lists]
            if not mine:
                continue
            try:
                post(url, json.dumps({"changes": mine}).encode())
            except Exception as e:  # one broken hook must not stop the others
                log.warning("webhook for user %s failed: %s", hook["user_id"], e)
    finally:
        db.close()


def setup(ctx) -> None:
    ctx.on_change(lambda changes: deliver(ctx.connect, changes))
