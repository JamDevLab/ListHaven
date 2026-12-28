"""Hybrid logical clock: wall-clock milliseconds, a counter and the origin id.

Encoded so that plain string comparison is the total order; the origin breaks ties.
Mirrors frontend/src/sync/hlc.ts; both are checked against shared/sync-vectors/hlc.json.
"""

import re

_PATTERN = re.compile(r"([0-9]{15}):([0-9]{5}):([a-z0-9-]{1,64})")
_MAX_COUNTER = 99_999
MAX_AHEAD_MS = 60 * 60 * 1000
"""The server refuses changes stamped further ahead of its clock than this."""


def is_valid_hlc(h: str) -> bool:
    return isinstance(h, str) and _PATTERN.fullmatch(h) is not None


def _parse(h: str) -> tuple[int, int, str]:
    m = _PATTERN.fullmatch(h) if isinstance(h, str) else None
    if not m:
        raise ValueError(f"invalid HLC: {h!r}")
    return int(m[1]), int(m[2]), m[3]


def _format(ms: int, counter: int, origin: str) -> str:
    if counter > _MAX_COUNTER:
        ms, counter = ms + 1, 0
    return f"{ms:015d}:{counter:05d}:{origin}"


def tick(last: str, now: int) -> str:
    """Next timestamp for a local change."""
    l_ms, l_c, origin = _parse(last)
    ms = max(l_ms, now)
    return _format(ms, l_c + 1 if ms == l_ms else 0, origin)


def receive(last: str, remote: str, now: int) -> str:
    """Next local timestamp after seeing a remote one, so later local changes sort after it."""
    l_ms, l_c, origin = _parse(last)
    r_ms, r_c, _ = _parse(remote)
    ms = max(l_ms, r_ms, now)
    if ms == l_ms and ms == r_ms:
        counter = max(l_c, r_c) + 1
    elif ms == l_ms:
        counter = l_c + 1
    elif ms == r_ms:
        counter = r_c + 1
    else:
        counter = 0
    return _format(ms, counter, origin)


def too_far_ahead(h: str, now: int) -> bool:
    return _parse(h)[0] > now + MAX_AHEAD_MS


def server_tick(last: str | None, now: int, origin: str = "server") -> str:
    """Timestamp for a server-written field: sorts after `last`, origin `server` (or an add-on's name)."""
    if last is None:
        return _format(now, 0, origin)
    l_ms, l_c, _ = _parse(last)
    ms = max(l_ms, now)
    return _format(ms, l_c + 1 if ms == l_ms else 0, origin)


def hlc_ms(h: str) -> int:
    """When the change was made, in milliseconds."""
    return _parse(h)[0]
