"""Photos of tasks: who may upload and see them, what is accepted, and when files go."""

import sqlite3
from pathlib import Path

import pytest

from listhaven import maintenance, restore
from listhaven.photos import jpeg_size
from test_accounts import API, DAY
from test_api import H2, H3, ch
from test_sharing import L, account, link, push, shared, srv  # noqa: F401

THUMB = "data:image/jpeg;base64,/9j/4AAQ"


def jpeg(width=1280, height=960, extra=b"x" * 100):
    app0 = b"\xff\xe0\x00\x04ab"
    return b"\xff\xd8" + app0 + b"\xff\xc0\x00\x11\x08" + height.to_bytes(2) + width.to_bytes(2) + extra


def photo(id_="p1"):
    return {"id": id_, "thumb": THUMB}


def send(client, data=None, list_id=L, id_="p1", type_="image/jpeg"):
    return client.post(f"{API}/lists/{list_id}/photos/{id_}", content=jpeg() if data is None else data, headers={"content-type": type_}).status_code


def get(client, list_id=L, id_="p1"):
    return client.get(f"{API}/lists/{list_id}/photos/{id_}")


def files(srv):
    return sorted((Path(srv.db_path).parent / "photos").glob("*.jpg"))


@pytest.fixture
def pic(srv):  # noqa: F811
    """List L with task T, which has the photo p1."""
    shared(srv)
    assert push(srv.web, ch("tasks", "T", "attrs.photo", photo()))[0]["status"] == "accepted"
    assert send(srv.web) == 204
    return srv


def test_members_see_a_photo_and_strangers_do_not(pic):
    bob, _ = account(pic, "bob")
    assert get(bob).status_code == 404
    bob.post(f"{API}/list-invites/{link(pic, 'viewer')['token']}/accept")
    r = get(bob)
    assert (r.status_code, r.content, r.headers["content-type"]) == (200, jpeg(), "image/jpeg")
    assert r.headers["x-content-type-options"] == "nosniff" and "sandbox" in r.headers["content-security-policy"]
    assert "no-store" in r.headers["cache-control"]
    assert get(pic.client()).status_code == 401


def test_only_writers_upload_and_only_for_a_task(pic):
    bob, _ = account(pic, "bob")
    bob.post(f"{API}/list-invites/{link(pic, 'viewer')['token']}/accept")
    push(pic.web, ch("tasks", "T2", "listId", L), ch("tasks", "T2", "attrs.photo", photo("p2")))
    assert send(bob, id_="p2") == 403
    assert send(pic.web, id_="p3") == 409
    assert send(pic.client(), id_="p2") == 401
    assert len(files(pic)) == 1


def test_naming_a_foreign_photo_gives_no_access(pic):
    bob, _ = account(pic, "bob")
    push(bob, ch("lists", "bobs", "name", "B"), ch("lists", "other", "name", "O"), ch("tasks", "X", "listId", "bobs"), ch("tasks", "X", "attrs.photo", photo()))
    assert get(bob, "bobs").status_code == 404
    push(bob, ch("tasks", "X", "listId", "other", H2))
    assert get(bob, "other").status_code == 404 and get(bob).status_code == 404
    # The id is not taken either: each list has its own photo of that name.
    assert send(bob, jpeg(10, 10), "other") == 204
    assert get(pic.web).content == jpeg() and get(bob, "other").content == jpeg(10, 10)


def test_a_photo_moves_with_its_task(pic):
    push(pic.web, ch("lists", "l2", "name", "Two"), ch("tasks", "T", "listId", "l2", H2))
    assert get(pic.web, "l2").status_code == 200 and get(pic.web).status_code == 404


def test_a_stored_photo_never_changes(pic):
    assert send(pic.web, jpeg(5, 5)) == 204
    assert get(pic.web).content == jpeg()


@pytest.mark.parametrize("data", [b"", b"<svg onload=alert(1)>", b"\x89PNG\r\n\x1a\n" + b"0" * 50, b"\xff\xd8", b"\xff\xd8\xff\xd9<script>",
                                  jpeg(0, 5), jpeg(5000, 10), jpeg(extra=b"x" * 1600 * 1024)])
def test_refuses_what_is_no_small_jpeg(srv, data):  # noqa: F811
    shared(srv)
    push(srv.web, ch("tasks", "T", "attrs.photo", photo()))
    assert send(srv.web, data) == 422
    assert files(srv) == []


def test_reads_the_size_behind_other_segments():
    assert jpeg_size(jpeg(640, 480)) == (640, 480)


def test_the_quota_is_per_account(pic, monkeypatch):
    push(pic.web, ch("tasks", "T2", "listId", L), ch("tasks", "T2", "attrs.photo", photo("p2")))
    monkeypatch.setenv("LISTHAVEN_PHOTO_QUOTA_MB", "0")
    assert send(pic.web, id_="p2") == 507
    assert len(files(pic)) == 1


@pytest.mark.parametrize("value", ["p1", {"id": "p1"}, {"id": "../x", "thumb": THUMB}, {"id": "p1", "thumb": "https://example.org/x.jpg"},
                                   {"id": "p1", "thumb": "data:image/svg+xml;base64,AAAA"}, {"id": "p1", "thumb": THUMB, "x": 1},
                                   {"id": "p1", "thumb": THUMB + "A" * 30_000}, {"id": 1, "thumb": THUMB}])
def test_refuses_a_preview_that_is_no_small_jpeg(srv, value):  # noqa: F811
    shared(srv)
    assert push(srv.web, ch("tasks", "T", "attrs.photo", value))[0]["reason"] == "invalid-value"


def test_a_removed_photo_goes_after_a_day(pic):
    maintenance.run(pic.app)
    push(pic.web, ch("tasks", "T", "attrs.photo", None, H2))
    maintenance.run(pic.app)
    push(pic.web, ch("tasks", "T", "attrs.photo", photo(), H3))  # undo
    pic.clock[0] += 2 * DAY
    maintenance.run(pic.app)
    assert get(pic.web).status_code == 200

    push(pic.web, ch("tasks", "T", "attrs.photo", None, f"{pic.clock[0]:015d}:00000:aaa"))
    maintenance.run(pic.app)
    pic.clock[0] += DAY
    maintenance.run(pic.app)
    assert get(pic.web).status_code == 404 and files(pic) == []


def test_photos_go_with_a_deleted_account(pic):
    bob, _ = account(pic, "bob")
    push(bob, ch("lists", "bobs", "name", "B"), ch("tasks", "X", "listId", "bobs"), ch("tasks", "X", "attrs.photo", photo()))
    assert send(bob, list_id="bobs") == 204 and len(files(pic)) == 2
    r = pic.web.post(f"{API}/admin/accounts/delete", json={"handle": "bob", "password": "correct horse"})
    assert r.status_code < 300, r.text
    maintenance.run(pic.app)
    pic.clock[0] += DAY
    maintenance.run(pic.app)
    assert len(files(pic)) == 1


def test_backups_share_the_photos_and_restore_brings_them_back(pic, monkeypatch):
    folder = Path(pic.db_path).parent
    maintenance.run(pic.app)
    [backup] = (folder / "backups").glob("*.db")
    [copy] = (folder / "backups" / "photos").glob("*.jpg")
    assert copy.read_bytes() == jpeg()
    push(pic.web, ch("tasks", "T", "attrs.photo", None, H2))
    for _ in range(2):
        pic.clock[0] += DAY
        maintenance.run(pic.app)
    assert files(pic) == [] and copy.exists()  # the first backup still needs it

    monkeypatch.setenv("LISTHAVEN_DB", pic.db_path)
    assert restore.main([str(backup)]) == 0
    assert get(pic.web).content == jpeg()


def test_a_copy_goes_with_the_last_backup_that_had_the_photo(pic, monkeypatch):
    monkeypatch.setenv("LISTHAVEN_BACKUP_KEEP", "2")
    copies = Path(pic.db_path).parent / "backups" / "photos"
    maintenance.run(pic.app)
    push(pic.web, ch("tasks", "T", "attrs.photo", None, H2))
    seen = []
    for _ in range(5):
        pic.clock[0] += DAY
        maintenance.run(pic.app)
        seen.append(len(list(copies.glob("*.jpg"))))
    assert seen[0] == 1 and seen[-1] == 0


def test_the_file_name_is_not_the_id(pic):
    db = sqlite3.connect(pic.db_path)
    assert db.execute("SELECT id FROM photos").fetchone()[0] == "p1" and "p1" not in files(pic)[0].name
    db.close()
