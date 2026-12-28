"""What the other members of a shared list are told: bundled, only what still holds, and never the writer."""

import pytest

from test_api import H2, H3, NOW, api, ch, statuses  # noqa: F401
from test_push import FakePush, SUB, subscribe
from test_reminders import NTFY, PUBLIC, Fake, db_of

MIN = 60 * 1000


@pytest.fixture
def shared(api):
    """Alice's list "Home", shared with bob, who gets push messages. Alice's name is Anna."""
    api.push("alice", ch("lists", "l1", "name", "Home"))
    db = db_of(api)
    db.execute("INSERT INTO users (id, handle, display_name, created_at) VALUES ('alice', 'alice', 'Anna', 0)")
    db.close()
    api.add_member("l1", "bob", "editor")
    subscribe(api, "bob")
    subscribe(api, "alice", {**SUB, "endpoint": "https://push.example.org/alice"})
    return api


def add(api, id_, title, user="alice", **more):
    fields = {"listId": "l1", "title": title, "createdBy": user, **more}
    assert set(statuses(api.push(user, *(ch("tasks", id_, k, v) for k, v in fields.items())))) == {"accepted"}


def tell(api, now=NOW + MIN, send=None):
    push, db = FakePush(), db_of(api)
    try:
        api.app.state.news.send_due(db, now, send or Fake(), PUBLIC, push)
    finally:
        db.close()
    return [(sub["endpoint"], p) for sub, p in push.calls]


def test_added_tasks_come_as_one_message_to_the_others(shared):
    add(shared, "t1", "Milk")
    add(shared, "t2", "Eggs")
    assert tell(shared, NOW + MIN - 1) == []  # may still be typing
    [(endpoint, message)] = tell(shared)
    assert endpoint == SUB["endpoint"]
    assert message == {"title": "Home", "body": "Anna added: Milk, Eggs", "listId": "l1", "news": {"kind": "added", "who": "Anna", "titles": ["Milk", "Eggs"], "more": 0}}
    assert tell(shared, NOW + 99 * MIN) == []  # once


def test_only_what_still_holds_is_told(shared):
    for i in range(8):
        add(shared, f"t{i}", f"Item {i}")
    add(shared, "sub", "Part", parentId="t0")
    shared.push("alice", ch("tasks", "t0", "done", True), ch("tasks", "t1", "deleted", True))
    [(_, message)] = tell(shared)
    assert message["news"]["titles"] == [f"Item {i}" for i in range(2, 7)] and message["news"]["more"] == 1


def test_a_change_to_a_task_is_no_news(shared):
    add(shared, "t1", "Milk")
    tell(shared)
    shared.push("alice", ch("tasks", "t1", "title", "Oat milk", H2), ch("tasks", "t1", "done", True, H2))
    assert tell(shared, NOW + 99 * MIN) == []


def test_an_assigned_task_is_told_to_that_person_only(shared):
    shared.add_member("l1", "carol", "editor")
    subscribe(shared, "carol", {**SUB, "endpoint": "https://push.example.org/carol"})
    add(shared, "t1", "Bins", **{"attrs.assignee": "bob"})
    told = {endpoint: m["body"] for endpoint, m in tell(shared)}
    assert told == {SUB["endpoint"]: "Anna assigned to you: Bins", "https://push.example.org/carol": "Anna added: Bins"}
    shared.push("bob", ch("tasks", "t1", "attrs.assignee", "bob", H2))  # to oneself
    assert tell(shared, NOW + 99 * MIN) == []


def test_going_shopping_is_told_at_once(shared):
    shared.push("alice", ch("lists", "l1", "shoppingAt", NOW))
    [(_, message)] = tell(shared, NOW)
    assert message["body"] == "Anna is going shopping"
    shared.push("alice", ch("lists", "l1", "shoppingAt", None, H2))
    assert tell(shared, NOW + 99 * MIN) == []


@pytest.mark.parametrize("field,value", [("notify", False), ("archived", True)])
def test_a_member_can_turn_it_off(shared, field, value):
    assert statuses(shared.push("bob", ch("listMembers", "l1:bob", field, value))) == ["accepted"]
    add(shared, "t1", "Milk")
    assert tell(shared) == []


def test_former_members_and_private_lists_hear_nothing(shared):
    add(shared, "t1", "Milk")
    db = db_of(shared)
    db.execute("DELETE FROM memberships WHERE user_id = 'bob'")
    db.close()
    assert tell(shared) == []
    add(shared, "t2", "Diary")
    assert shared.app.state.news._waiting == {}


def test_ntfy_gets_it_too(shared):
    shared.push("bob", ch("userSettings", "bob", "ntfyUrl", NTFY))
    add(shared, "t1", "Milk")
    send = Fake()
    tell(shared, send=send)
    [(url, headers, body)] = send.calls
    assert url == NTFY and headers["Title"] == "Home" and headers["Click"] == f"{PUBLIC}/#/list/l1" and body == b"Anna added: Milk"
