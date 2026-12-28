"""`suggestions` is a list-scoped entity (members read, owner/editor write) and lists accept categoryOrder."""

import pytest

from test_api import H1, H2, H3, api, ch, reasons, statuses  # noqa: F401


@pytest.fixture
def shop(api):
    api.push("alice", ch("lists", "l1", "name", "Shop"))
    api.add_member("l1", "bob", "editor")
    api.add_member("l1", "carol", "viewer")
    return api


def test_members_read_suggestions_others_do_not(shop):
    res = shop.push("alice", ch("suggestions", "l1:k3x9", "name", "Milch"), ch("suggestions", "l1:k3x9", "uses", 2))
    assert statuses(res) == ["accepted", "accepted"]
    for user in ("alice", "bob", "carol"):
        assert {c["field"] for c in shop.pull(user)["changes"] if c["entity"] == "suggestions"} == {"name", "uses"}
    assert [c for c in shop.pull("dave")["changes"] if c["entity"] == "suggestions"] == []


def test_editor_writes_viewer_and_stranger_are_rejected(shop):
    assert statuses(shop.push("bob", ch("suggestions", "l1:a", "name", "Brot"))) == ["accepted"]
    assert reasons(shop.push("carol", ch("suggestions", "l1:a", "uses", 9, H2))) == ["forbidden"]
    assert reasons(shop.push("carol", ch("suggestions", "l1:b", "name", "Nope"))) == ["forbidden"]
    assert reasons(shop.push("dave", ch("suggestions", "l1:c", "name", "Nope"))) == ["not-a-member"]
    assert reasons(shop.push("dave", ch("suggestions", "l1:a", "uses", 9, H3))) == ["forbidden"]


def test_suggestion_needs_an_existing_list_and_a_valid_id(shop):
    assert reasons(shop.push("alice", ch("suggestions", "gone:a", "name", "x"))) == ["unknown-scope"]
    assert reasons(shop.push("alice", ch("suggestions", "nocolon", "name", "x"))) == ["invalid-id"]


def test_two_devices_meet_on_one_row_last_writer_wins_per_field(shop):
    shop.push("alice", ch("suggestions", "l1:a", "uses", 1, H1), ch("suggestions", "l1:a", "name", "Milch", H1))
    shop.push("bob", ch("suggestions", "l1:a", "uses", 2, H2))
    shop.push("alice", ch("suggestions", "l1:a", "uses", 5, H1))  # older: ignored
    got = {c["field"]: c["value"] for c in shop.pull("carol")["changes"] if c["entity"] == "suggestions"}
    assert got == {"uses": 2, "name": "Milch"}


def test_category_order_is_a_list_of_strings(shop):
    assert statuses(shop.push("bob", ch("lists", "l1", "categoryOrder", ["Vorrat", "Getränke"]))) == ["accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", "categoryOrder", "Vorrat", H2))) == ["invalid-value"]
    assert reasons(shop.push("carol", ch("lists", "l1", "categoryOrder", [], H3))) == ["forbidden"]


def test_tags_have_id_name_and_color(shop):
    bug = {"id": "b", "name": "Bug", "color": "red"}
    assert statuses(shop.push("bob", ch("lists", "l1", "tags", [bug]))) == ["accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", "tags", [{"id": "b"}], H2))) == ["invalid-value"]
    assert reasons(shop.push("bob", ch("lists", "l1", "tags", ["Bug"], H2))) == ["invalid-value"]
    assert statuses(shop.push("bob", ch("lists", "l1", "tags", None, H2))) == ["accepted"]


@pytest.mark.parametrize("field", ["columns", "categories"])
def test_columns_and_categories_have_an_id_and_maybe_a_name(shop, field):
    assert statuses(shop.push("bob", ch("lists", "l1", field, [{"id": "open", "name": "Ideas"}, {"id": "done"}]))) == ["accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", field, [{"name": "Ideas"}], H2))) == ["invalid-value"]
    assert reasons(shop.push("bob", ch("lists", "l1", field, [{"id": "open", "name": 1}], H2))) == ["invalid-value"]


def test_photos_of_a_list_are_switched_with_true_or_false(shop):
    assert statuses(shop.push("bob", ch("lists", "l1", "photos", False))) == ["accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", "photos", "no", H2))) == ["invalid-value"]
    assert statuses(shop.push("bob", ch("lists", "l1", "grouped", False))) == ["accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", "grouped", "no", H2))) == ["invalid-value"]


def test_reset_fields_of_a_list_are_validated(shop):
    assert statuses(shop.push("bob", ch("lists", "l1", "lastResetAt", 1764000000000), ch("lists", "l1", "resetEvery", "weekly"))) == ["accepted", "accepted"]
    assert reasons(shop.push("bob", ch("lists", "l1", "lastResetAt", "yesterday", H2))) == ["invalid-value"]
    assert reasons(shop.push("bob", ch("lists", "l1", "lastResetAt", True, H2))) == ["invalid-value"]
    assert reasons(shop.push("bob", ch("lists", "l1", "resetEvery", "hourly", H2))) == ["invalid-value"]
    assert reasons(shop.push("carol", ch("lists", "l1", "resetEvery", "off", H3))) == ["forbidden"]
