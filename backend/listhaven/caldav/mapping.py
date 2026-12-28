"""Task <-> VTODO. What is mapped and who wins a conflict: docs/integrations.md."""

import math
import re
from datetime import date, datetime, timezone
from typing import Any

from listhaven.caldav import ical

UNITS = ("pcs", "g", "kg", "ml", "l", "pack", "can", "bottle")  # frontend/src/listtypes/builtin.ts

# Port of frontend/src/listtypes/quantity.ts (same group numbers).
_GLYPHS = {"½": 1 / 2, "¼": 1 / 4, "¾": 3 / 4, "⅓": 1 / 3, "⅔": 2 / 3}
_G = "[½¼¾⅓⅔]"
_LEADING = re.compile(
    rf"^\s*(?:(\d+)\s*({_G})|(\d+)\s+(\d+)/(\d+)|(\d+)/(\d+)|({_G})|(\d+(?:[.,]\d+)?))\s+(\S.*)$", re.ASCII
)


def _amount(m: re.Match) -> float | None:
    if m[2]:
        return int(m[1]) + _GLYPHS[m[2]]
    if m[3]:
        return int(m[3]) + int(m[4]) / int(m[5]) if int(m[5]) else None
    if m[6]:
        return int(m[6]) / int(m[7]) if int(m[7]) else None
    if m[8]:
        return _GLYPHS[m[8]]
    return float(m[9].replace(",", "."))


def parse_leading_quantity(text: str) -> tuple[float | None, str | None, str]:
    """"1/2 kg Mehl" -> (0.5, "kg", "Mehl"); no leading amount -> (None, None, text)."""
    m = _LEADING.match(text)
    try:
        q = _amount(m) if m else None
    except OverflowError:
        q = None
    if not m or q is None or q >= 1e12:  # the limit of attrs.quantity; more than that is no amount
        return None, None, text.strip()
    title = m[10].strip()
    word, _, rest = title.partition(" ")
    unit = next((u for u in UNITS if u.lower() == word.lower()), None)
    if unit and rest.strip():
        return q, unit, rest.strip()
    return q, None, title


def format_quantity(n: float) -> str:
    whole = math.floor(n + 0.01)
    for f, glyph in ((1 / 4, "¼"), (1 / 3, "⅓"), (1 / 2, "½"), (2 / 3, "⅔"), (3 / 4, "¾")):
        if abs(n - whole - f) < 0.01:
            return f"{whole or ''}{glyph}"
    return f"{round(n, 2):g}"


def summary_of(task: dict, shopping: bool) -> str:
    q = task["attrs"].get("quantity")
    if not shopping or not isinstance(q, (int, float)) or isinstance(q, bool):
        return task["title"]
    unit = task["attrs"].get("unit")
    return " ".join([format_quantity(q), *([unit] if isinstance(unit, str) and unit else []), task["title"]])


def _utc(ms: int) -> str:
    return datetime.fromtimestamp(ms / 1000, timezone.utc).strftime("%Y%m%dT%H%M%SZ")


def iso_to_ms(s: str) -> int:
    return int(datetime.fromisoformat(s.replace("Z", "+00:00")).timestamp() * 1000)


def to_ical(task: dict, uid: str, parent_uid: str | None, created_ms: int, modified_ms: int, shopping: bool) -> str:
    props = [("UID", ical.escape(uid)), ("DTSTAMP", _utc(modified_ms)), ("CREATED", _utc(created_ms)),
             ("LAST-MODIFIED", _utc(modified_ms)), ("SUMMARY", ical.escape(summary_of(task, shopping)))]
    if task["note"]:
        props.append(("DESCRIPTION", ical.escape(task["note"])))
    if task["dueDate"]:
        d = task["dueDate"].replace("-", "")
        props.append(("DUE", f"{d}T{task['dueTime'].replace(':', '')}00") if task["dueTime"] else ("DUE;VALUE=DATE", d))
    props.append(("STATUS", "COMPLETED" if task["done"] else "NEEDS-ACTION"))
    if task["done"] and task["doneAt"]:
        props.append(("COMPLETED", _utc(iso_to_ms(task["doneAt"]))))
    if parent_uid:
        props.append(("RELATED-TO", ical.escape(parent_uid)))
    if task["rrule"]:
        props.append(("RRULE", task["rrule"]))
    if shopping and task["attrs"].get("category"):
        props.append(("CATEGORIES", ical.escape(str(task["attrs"]["category"]))))
    return ical.build(props)


def _due(value: str, params: dict[str, str]) -> tuple[str | None, str | None]:
    if params.get("VALUE") == "DATE" or len(value) == 8:
        return date.fromisoformat(f"{value[:4]}-{value[4:6]}-{value[6:8]}").isoformat(), None
    dt = datetime.strptime(value[:15], "%Y%m%dT%H%M%S")
    if value.endswith("Z"):
        # shortcut: UTC times become wall clock in the server's time zone (TZ env), not the phone's; per-user zone later.
        dt = dt.replace(tzinfo=timezone.utc).astimezone().replace(tzinfo=None)
    return dt.date().isoformat(), dt.strftime("%H:%M")


def parse_todo(text: str) -> dict[str, Any]:
    """What a client sent, reduced to the mapped properties. Raises ValueError for unusable data."""
    props = ical.parse_vtodo(text)

    def first(name: str):
        return next(((p, v) for n, p, v in props if n == name), None)

    out: dict[str, Any] = {"uid": None, "title": "", "note": None, "dueDate": None, "dueTime": None, "done": False,
                           "completedMs": None, "parentUid": None, "rrule": None, "category": None}
    if f := first("UID"):
        out["uid"] = ical.unescape(f[1]).strip() or None
    if f := first("SUMMARY"):
        out["title"] = ical.unescape(f[1]).strip()
    if f := first("DESCRIPTION"):
        out["note"] = ical.unescape(f[1]) or None
    if f := first("DUE"):
        out["dueDate"], out["dueTime"] = _due(f[1].strip(), f[0])
    status, completed = first("STATUS"), first("COMPLETED")
    if completed:
        try:
            out["completedMs"] = int(datetime.strptime(completed[1].strip()[:15], "%Y%m%dT%H%M%S").replace(tzinfo=timezone.utc).timestamp() * 1000)
        except ValueError:
            pass
    s = status[1].strip().upper() if status else None
    out["done"] = s == "COMPLETED" if s else completed is not None
    for n, p, v in props:  # the first RELATED-TO that is a parent
        if n == "RELATED-TO" and p.get("RELTYPE", "PARENT").upper() == "PARENT":
            out["parentUid"] = ical.unescape(v).strip() or None
            break
    if f := first("RRULE"):
        out["rrule"] = f[1].strip() or None
    cats = [c for n, _, v in props if n == "CATEGORIES" for c in ical.split_list(v)]
    out["category"] = cats[0] if cats else None
    return out
