"""Value rules for the synced fields the server (REST, CalDAV, reminders, add-ons) or every member's app relies on.

Unknown fields stay free-form (ADR 0004); a wrong type in a known one would break these readers for every list member.
"""

import re
from collections.abc import Callable
from datetime import date, datetime
from typing import Any
from urllib.parse import urlsplit

from listhaven.rest.position import valid_key

Check = Callable[[Any], bool]


def valid_https_url(value: Any) -> bool:
    """None clears it; otherwise an https:// URL (the server POSTs to it, so no plain http)."""
    if value is None:
        return True
    if not isinstance(value, str) or len(value) > 500 or not value.isprintable() or " " in value:
        return False
    try:
        parts = urlsplit(value)
        return parts.scheme == "https" and bool(parts.hostname)
    except ValueError:
        return False


def _text(v: Any) -> bool:
    return isinstance(v, str)


def _int(v: Any) -> bool:
    return isinstance(v, int) and not isinstance(v, bool)


def _ms(v: Any) -> bool:
    return _int(v) and 0 <= v < 2**53  # what JavaScript counts exactly; SQLite stops at 2**63


def _quantity(v: Any) -> bool:
    return not isinstance(v, (int, float)) or abs(v) < 1e12  # CalDAV writes it as text; a huge int does not fit a float


def _date(v: Any) -> bool:
    try:
        return isinstance(v, str) and date.fromisoformat(v).isoformat() == v
    except ValueError:
        return False


def _timestamp(v: Any) -> bool:
    try:
        return isinstance(v, str) and 1900 <= datetime.fromisoformat(v).year < 9999
    except ValueError:
        return False


def _matches(pattern: str) -> Check:
    return lambda v: isinstance(v, str) and re.fullmatch(pattern, v) is not None


def _optional(check: Check) -> Check:
    return lambda v: v is None or check(v)


_rrule: Check = lambda v: isinstance(v, str) and v.isprintable()  # noqa: E731  written into iCal as it is: no line breaks

_tags: Check = lambda v: isinstance(v, list) and all(  # noqa: E731
    isinstance(x, dict) and all(_text(x.get(k)) for k in ("id", "name", "color")) for x in v
)

_extra_fields: Check = lambda v: isinstance(v, list) and all(  # noqa: E731
    isinstance(x, dict) and _text(x.get("key")) and _text(x.get("kind")) and isinstance(x.get("label"), dict) for x in v
)

_named: Check = lambda v: isinstance(v, list) and all(  # noqa: E731
    isinstance(x, dict) and _text(x.get("id")) and _optional(_text)(x.get("name")) for x in v
)

JPEG_DATA = r"data:image/jpeg;base64,[A-Za-z0-9+/]+={0,2}"

_photo: Check = lambda v: isinstance(v, dict) and set(v) == {"id", "thumb"} and all(map(_text, v.values())) and (  # noqa: E731
    re.fullmatch(r"[A-Za-z0-9-]{1,64}", v["id"]) is not None
    and len(v["thumb"]) <= 30_000
    and re.fullmatch(JPEG_DATA, v["thumb"]) is not None  # shown by every member's app
)

CHECKS: dict[tuple[str, str], Check] = {
    ("lists", "name"): _text,
    ("lists", "listType"): _text,
    ("lists", "extraFields"): _optional(_extra_fields),
    ("lists", "categoryOrder"): _optional(lambda v: isinstance(v, list) and all(map(_text, v))),
    ("lists", "tags"): _optional(_tags),
    ("lists", "columns"): _optional(_named),
    ("lists", "categories"): _optional(_named),
    ("lists", "icon"): _optional(_text),
    ("lists", "lastResetAt"): _ms,
    ("lists", "shoppingAt"): _optional(_ms),
    ("lists", "shoppingBy"): _optional(_text),
    ("lists", "photos"): _optional(lambda v: isinstance(v, bool)),
    ("lists", "grouped"): _optional(lambda v: isinstance(v, bool)),
    ("lists", "resetEvery"): lambda v: v in ("daily", "weekly", "off"),
    ("listMembers", "name"): _optional(_text),
    ("listMembers", "notify"): _optional(lambda v: isinstance(v, bool)),
    ("tasks", "title"): _text,
    ("tasks", "note"): _optional(_text),
    ("tasks", "position"): lambda v: isinstance(v, str) and valid_key(v),
    ("tasks", "parentId"): _optional(_text),
    ("tasks", "dueDate"): _optional(_date),
    ("tasks", "dueTime"): _optional(_matches(r"([01]\d|2[0-3]):[0-5]\d")),
    ("tasks", "rrule"): _optional(_rrule),
    ("tasks", "createdAt"): _optional(_timestamp),
    ("tasks", "doneAt"): _optional(_timestamp),
    ("tasks", "attrs.tags"): _optional(lambda v: isinstance(v, list) and all(map(_text, v))),
    ("tasks", "attrs.quantity"): _quantity,
    ("tasks", "attrs.assignee"): _optional(_text),
    ("tasks", "attrs.photo"): _optional(_photo),
    ("tasks", "icon"): _optional(_text),
    ("tasks", "attrs.davName"): _optional(_text),
    ("tasks", "attrs.icalUid"): _optional(_text),
    ("suggestions", "name"): _text,
    ("suggestions", "quantity"): _optional(lambda v: isinstance(v, (int, float)) and _quantity(v)),
    ("suggestions", "unit"): _optional(_text),
    ("suggestions", "category"): _optional(_text),
    ("suggestions", "icon"): _optional(_text),
    ("suggestions", "uses"): _ms,
    ("suggestions", "lastUsedAt"): _ms,
    ("reminders", "remindAt"): _optional(_ms),
    ("userSettings", "ntfyUrl"): valid_https_url,
    ("userSettings", "webhookUrl"): valid_https_url,
    ("userSettings", "reminderWebhookUrl"): valid_https_url,
}


def valid_value(entity: str, field: str, value: Any) -> bool:
    check = CHECKS.get((entity, field))
    return check is None or check(value)
