"""REST API for integrations: lists and tasks CRUD through the server change path."""

import pytest

from listhaven.rest.position import key_before
from test_api import NOW, api, ch, own, statuses  # noqa: F401

R = "/api/v1"


def call(api, user, method, path, **kw):
    api.user = user
    return api.client.request(method, f"{R}{path}", **kw)


def seed(api):
    """Alice owns list l1 ("Home", todo) with t1 "Milk"; Bob is an editor, Carol a viewer."""
    api.push("alice", ch("lists", "l1", "name", "Home"), ch("lists", "l1", "listType", "todo"),
             ch("tasks", "t1", "listId", "l1"), ch("tasks", "t1", "title", "Milk"), ch("tasks", "t1", "position", "a0"),
             ch("tasks", "t1", "attrs.quantity", 2), ch("tasks", "t1", "dueDate", "2026-12-01"))
    api.add_member("l1", "bob", "editor")
    api.add_member("l1", "carol", "viewer")


def test_key_before_matches_fractional_indexing():
    # expected values from frontend generateKeyBetween(null, b)
    for b, want in [(None, "a0"), ("a0", "Zz"), ("a1", "a0"), ("a0V", "a0"), ("Zz", "Zy"), ("b00", "az"), ("Zz0V", "Zz")]:
        assert key_before(b) == want and want < (b or "~")


def test_lists_with_role_and_own_name(api):
    seed(api)
    api.push("bob", ch("listMembers", "l1:bob", "name", "Our home"))
    api.push("alice", ch("lists", "l2", "name", "Gone"), ch("lists", "l2", "deleted", True))
    assert call(api, "alice", "GET", "/lists").json() == [{"id": "l1", "name": "Home", "type": "todo", "role": "owner"}]
    assert call(api, "bob", "GET", "/lists").json() == [{"id": "l1", "name": "Our home", "type": "todo", "role": "editor"}]
    assert call(api, "dave", "GET", "/lists").json() == []


def test_list_tasks_with_filter_and_star(api):
    seed(api)
    api.push("alice", ch("tasks", "t2", "listId", "l1"), ch("tasks", "t2", "title", "Eggs"), ch("tasks", "t2", "done", True), ch("tasks", "t2", "position", "a1"),
             ch("tasks", "t3", "listId", "l1"), ch("tasks", "t3", "title", "Old"), ch("tasks", "t3", "deleted", True),
             ch("taskStars", "t1:alice", "starredAt", "2026-01-01"))
    tasks = call(api, "alice", "GET", "/lists/l1/tasks").json()
    assert [t["id"] for t in tasks] == ["t1", "t2"]
    t1 = tasks[0]
    assert t1 == {"id": "t1", "listId": "l1", "title": "Milk", "note": None, "done": False, "doneAt": None, "dueDate": "2026-12-01",
                  "dueTime": None, "rrule": None, "parentId": None, "position": "a0", "attrs": {"quantity": 2}, "starred": True}
    assert call(api, "bob", "GET", "/lists/l1/tasks").json()[0]["starred"] is False  # stars are private
    assert [t["id"] for t in call(api, "alice", "GET", "/lists/l1/tasks?done=true").json()] == ["t2"]
    assert [t["id"] for t in call(api, "alice", "GET", "/lists/l1/tasks?done=false").json()] == ["t1"]
    assert call(api, "dave", "GET", "/lists/l1/tasks").status_code == 404
    assert call(api, "carol", "GET", "/lists/l1/tasks").status_code == 200  # viewers read


def test_create_goes_on_top_and_shows_up_in_sync_pull(api):
    seed(api)
    since = api.pull("alice")["cursor"]
    r = call(api, "bob", "POST", "/lists/l1/tasks", json={"title": "Bread", "note": "whole grain", "dueDate": "2026-12-02",
                                                           "dueTime": "09:30", "attrs": {"quantity": 3}})
    assert r.status_code == 201, r.text
    t = r.json()
    assert t["title"] == "Bread" and t["done"] is False and t["position"] < "a0" and t["attrs"] == {"quantity": 3}
    assert [x["title"] for x in call(api, "alice", "GET", "/lists/l1/tasks").json()] == ["Bread", "Milk"]  # by position
    pulled = {(c["id"], c["field"]): c for c in api.pull("alice", since)["changes"]}
    assert pulled[(t["id"], "title")]["value"] == "Bread"
    assert pulled[(t["id"], "listId")]["value"] == "l1"
    assert pulled[(t["id"], "createdBy")]["value"] == "bob"
    assert pulled[(t["id"], "attrs.quantity")]["value"] == 3
    assert pulled[(t["id"], "title")]["hlc"].endswith(":server")


def test_create_subtask_rules(api):
    seed(api)
    ok = call(api, "alice", "POST", "/lists/l1/tasks", json={"title": "Sub", "parentId": "t1"})
    assert ok.status_code == 201 and ok.json()["parentId"] == "t1"
    assert call(api, "alice", "POST", "/lists/l1/tasks", json={"title": "Deep", "parentId": ok.json()["id"]}).status_code == 422
    assert call(api, "alice", "POST", "/lists/l1/tasks", json={"title": "X", "parentId": "nope"}).status_code == 422
    assert call(api, "alice", "POST", "/lists/l1/tasks", json={"title": ""}).status_code == 422
    assert call(api, "alice", "POST", "/lists/l1/tasks", json={"title": "x", "dueDate": "tomorrow"}).status_code == 422


def test_roles_on_writes(api):
    seed(api)
    body = {"title": "Nope"}
    assert call(api, "carol", "POST", "/lists/l1/tasks", json=body).status_code == 403
    assert call(api, "dave", "POST", "/lists/l1/tasks", json=body).status_code == 404
    assert call(api, "carol", "PATCH", "/tasks/t1", json={"title": "x"}).status_code == 403
    assert call(api, "carol", "DELETE", "/tasks/t1").status_code == 403
    assert call(api, "dave", "PATCH", "/tasks/t1", json={"title": "x"}).status_code == 404
    assert call(api, "dave", "DELETE", "/tasks/t1").status_code == 404
    assert call(api, "bob", "PATCH", "/tasks/t1", json={"title": "ok"}).status_code == 200


def test_patch_partial_done_and_clear(api):
    seed(api)
    r = call(api, "bob", "PATCH", "/tasks/t1", json={"done": True, "note": "n", "attrs": {"quantity": None, "unit": "l"}})
    t = r.json()
    assert t["done"] is True and t["doneAt"] and t["note"] == "n" and t["title"] == "Milk"
    assert t["attrs"] == {"unit": "l"}
    pulled = {c["field"]: c["value"] for c in api.pull("alice")["changes"] if c["id"] == "t1"}
    assert pulled["doneBy"] == "bob" and pulled["done"] is True
    r = call(api, "bob", "PATCH", "/tasks/t1", json={"done": False, "dueDate": None})
    t = r.json()
    assert t["done"] is False and t["doneAt"] is None and t["dueDate"] is None
    assert call(api, "bob", "PATCH", "/tasks/t1", json={"title": None}).status_code == 422
    assert call(api, "bob", "PATCH", "/tasks/t1", json={"dueTime": "9am"}).status_code == 422


def test_delete_is_soft_and_synced(api):
    seed(api)
    assert call(api, "bob", "DELETE", "/tasks/t1").status_code == 204
    assert call(api, "alice", "GET", "/lists/l1/tasks").json() == []
    assert call(api, "bob", "DELETE", "/tasks/t1").status_code == 404
    assert call(api, "bob", "PATCH", "/tasks/t1", json={"title": "x"}).status_code == 404
    deleted = [c for c in api.pull("alice")["changes"] if c["id"] == "t1" and c["field"] == "deleted"]
    assert deleted[0]["value"] is True


def test_live_notify_reaches_hub(api):
    seed(api)
    seen = []
    api.app.state.hub.connected = lambda: {"alice"}
    api.app.state.hub.notify = lambda users: seen.append(users)
    call(api, "bob", "POST", "/lists/l1/tasks", json={"title": "Live"})
    assert seen == [{"alice"}]


def test_docs_are_served_under_api(api):
    assert api.client.get("/api/docs").status_code == 404  # it would load scripts from a CDN
    spec = api.client.get("/api/openapi.json").json()
    assert "/api/v1/lists/{list_id}/tasks" in spec["paths"]
