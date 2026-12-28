"""Live sync: the hub, who gets notified, and one real event stream."""

import asyncio
import threading
import time

import pytest

from listhaven.sync import events
from test_accounts import API
from test_api import H2, ch
from test_sharing import L, account, link, push, shared, srv  # noqa: F401  (srv is a fixture)


class RecordingHub:
    """Stands in for the hub: pretends these users are connected and records who is notified."""

    def __init__(self, connected):
        self._connected = set(connected)
        self.notified = set()

    def connected(self):
        return self._connected

    def notify(self, users):
        self.notified |= users


def test_hub_notifies_only_the_given_users_from_another_thread():
    async def scenario():
        hub = events.Hub()
        a, b = hub.subscribe("a"), hub.subscribe("b")
        assert hub.connected() == {"a", "b"}
        threading.Thread(target=hub.notify, args=({"a"},)).start()
        assert await asyncio.wait_for(a.get(), 2) == "changed"
        await asyncio.sleep(0.05)
        assert b.empty()
        # a full queue drops further signals without an error
        hub.notify({"a"}), hub.notify({"a"})
        await asyncio.sleep(0.05)
        assert a.qsize() == 1
        hub.unsubscribe("a", a)
        assert hub.connected() == {"b"}

    asyncio.run(scenario())


def test_a_push_notifies_members_of_the_list_and_not_strangers(srv):
    owner = shared(srv)
    bob, bob_id = account(srv, "bob")
    carol, carol_id = account(srv, "carol")
    bob.post(f"{API}/list-invites/{link(srv)['token']}/accept")
    hub = srv.app.state.hub = RecordingHub({owner, bob_id, carol_id})

    push(bob, ch("tasks", "T", "title", "beer", H2))
    assert hub.notified == {owner, bob_id}

    hub.notified.clear()
    push(carol, ch("lists", "other", "name", "Mine"))  # carol's own list
    assert hub.notified == {carol_id}

    hub.notified.clear()
    push(bob, ch("tasks", "T", "title", "beer", H2))  # nothing new is written
    assert hub.notified == set()


def test_a_membership_change_notifies_the_owner_and_the_new_member(srv):
    owner = shared(srv)
    bob, bob_id = account(srv, "bob")
    hub = srv.app.state.hub = RecordingHub({owner, bob_id})
    assert bob.post(f"{API}/list-invites/{link(srv)['token']}/accept").status_code == 200
    assert hub.notified == {owner, bob_id}  # the owner via memberCount, bob via his role row

    hub.notified.clear()
    assert bob.post(f"{API}/list-invites/nonsense/accept").status_code == 404  # an error notifies nobody
    assert hub.notified == set()


def test_the_event_stream_delivers_changed_and_ends_on_stop(srv, monkeypatch):
    monkeypatch.setattr(events, "HEARTBEAT_SECONDS", 0.1)
    owner = shared(srv)
    bob, _ = account(srv, "bob")
    bob.post(f"{API}/list-invites/{link(srv)['token']}/accept")
    body = []

    def read_stream():
        # TestClient hands the body over only when the stream ends, so the main thread ends it with the stop signal.
        with srv.web.stream("GET", f"{API}/sync/events") as r:
            body.append((r.status_code, r.headers, r.read().decode()))

    reader = threading.Thread(target=read_stream)
    reader.start()
    deadline = time.time() + 5
    while owner not in srv.app.state.hub.connected() and time.time() < deadline:
        time.sleep(0.02)
    assert owner in srv.app.state.hub.connected()

    push(bob, ch("tasks", "T", "title", "beer", H2))
    time.sleep(0.3)
    srv.app.state.events_stop.set()
    reader.join(5)
    assert not reader.is_alive()

    status, headers, text = body[0]
    assert status == 200
    assert headers["content-type"].startswith("text/event-stream")
    assert headers["x-accel-buffering"] == "no" and headers["cache-control"] == "no-cache"
    assert text.startswith(": connected\n\n")
    assert "event: changed\ndata: \n\n" in text
    assert ": ping\n\n" in text
    assert srv.app.state.hub.connected() == set()


def test_the_event_stream_needs_a_session(srv):
    assert srv.client().get(f"{API}/sync/events").status_code == 401
