"""Order keys for new tasks, compatible with frontend `fractional-indexing` (base 62 digits, A-Z/a-z heads)."""

import re
from collections.abc import Iterable

DIGITS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
HEADS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz"
SMALLEST = "A" + "0" * 26  # refused by the app


def _int_len(head: str) -> int:
    i = HEADS.index(head)
    return 27 - i if i < 26 else i - 24


def valid_key(key: str) -> bool:
    """What `generateKeyBetween` in the app accepts; any other key makes it throw for every member of the list."""
    if not re.fullmatch(r"[A-Za-z][0-9A-Za-z]*", key):
        return False
    size = _int_len(key[0])
    return len(key) >= size and not key[size:].endswith("0") and key != SMALLEST


def _decrement(x: str) -> str:
    trailing = ""
    for i in range(len(x) - 1, 0, -1):
        d = DIGITS.index(x[i]) - 1
        if d >= 0:
            return x[:i] + DIGITS[d] + trailing
        trailing = DIGITS[-1] + trailing
    h = HEADS.index(x[0])
    if h == 0:
        raise ValueError("cannot decrement any more")
    new = HEADS[h - 1]
    delta = _int_len(new) - _int_len(x[0])
    return new + (trailing + DIGITS[-1] if delta > 0 else trailing[1:] if delta < 0 else trailing)


def top_key(keys: Iterable[str]) -> str:
    """A key above all of these siblings; a task that never got a position does not count."""
    return key_before(min(filter(None, keys), default=None))


def key_before(first: str | None) -> str:
    """A key that sorts before `first` (the top task's key), or the first key of an empty list.

    shortcut: only the "put on top" case of generateKeyBetween.
    """
    if first is None:
        return "a0"
    integer = first[: _int_len(first[0])]
    key = integer if integer < first else _decrement(integer)
    return first if key == SMALLEST else key  # nothing fits above: equal keys are sorted by id
