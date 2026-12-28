"""Runs the shared vectors in shared/sync-vectors/; frontend/src/sync/sync.test.ts runs the same ones."""

import json
from pathlib import Path

import pytest

from listhaven.sync.hlc import is_valid_hlc, receive, tick, too_far_ahead
from listhaven.sync.merge import apply_changes, wins

VECTORS = Path(__file__).resolve().parents[2] / "shared" / "sync-vectors"
HLC = json.loads((VECTORS / "hlc.json").read_text())
MERGE = json.loads((VECTORS / "merge.json").read_text())


@pytest.mark.parametrize("v", HLC["tick"], ids=lambda v: v["why"])
def test_tick(v):
    assert tick(v["last"], v["now"]) == v["expect"]


@pytest.mark.parametrize("v", HLC["receive"], ids=lambda v: v["why"])
def test_receive(v):
    assert receive(v["last"], v["remote"], v["now"]) == v["expect"]


def test_plain_string_order():
    assert sorted(reversed(HLC["ascending"])) == HLC["ascending"]
    assert all(is_valid_hlc(h) for h in HLC["ascending"])


@pytest.mark.parametrize("h", HLC["invalid"])
def test_rejects_invalid(h):
    assert not is_valid_hlc(h)
    with pytest.raises(ValueError):
        tick(h, 0)


@pytest.mark.parametrize("v", HLC["tooFarAhead"], ids=lambda v: v["hlc"])
def test_too_far_ahead(v):
    assert too_far_ahead(v["hlc"], v["now"]) is v["expect"]


@pytest.mark.parametrize("v", MERGE["wins"], ids=lambda v: v["why"])
def test_wins(v):
    assert wins(v["current"], v["incoming"]) is v["expect"]


def test_converges_whatever_the_order():
    c = MERGE["converge"]
    forward, backward = {}, {}
    assert len(apply_changes(forward, c["changes"])) == c["acceptedInOrder"]
    apply_changes(backward, list(reversed(c["changes"])))
    assert forward == c["expect"]
    assert backward == c["expect"]
