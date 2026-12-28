"""Last-writer-wins per field. Mirrors frontend/src/sync/merge.ts."""

from typing import Any, TypedDict


class Stamped(TypedDict):
    value: Any
    hlc: str


class FieldChange(Stamped):
    """One change of one field; `attrs` keys are their own fields (`attrs.quantity`)."""

    entity: str
    id: str
    field: str


def wins(current: Stamped | None, incoming: Stamped) -> bool:
    """True if `incoming` replaces `current`. Equal HLC means the same change again."""
    return current is None or incoming["hlc"] > current["hlc"]


def field_key(c: FieldChange) -> str:
    return f"{c['entity']}/{c['id']}/{c['field']}"


def apply_changes(state: dict[str, Stamped], changes: list[FieldChange]) -> list[FieldChange]:
    """Applies changes to `state` in place and returns the ones that won."""
    accepted = []
    for c in changes:
        key = field_key(c)
        if wins(state.get(key), c):
            state[key] = {"value": c["value"], "hlc": c["hlc"]}
            accepted.append(c)
    return accepted
