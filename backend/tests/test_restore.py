import sqlite3

from listhaven import restore
from test_api import H2, api, ch  # noqa: F401


def test_devices_receive_changes_made_after_a_restore(api, tmp_path, monkeypatch):  # noqa: F811
    api.push("alice", ch("lists", "l1", "name", "Home"), ch("tasks", "kept", "listId", "l1"), ch("tasks", "kept", "title", "In the backup"))
    backup = tmp_path / "backup.db"
    source, target = sqlite3.connect(api.db_path), sqlite3.connect(backup)
    source.backup(target)
    source.close()
    target.close()
    api.push("alice", *(ch("tasks", "lost", f, v) for f, v in (("listId", "l1"), ("title", "After the backup"), ("note", "x"))))
    device = api.pull("alice")["cursor"]

    monkeypatch.setenv("LISTHAVEN_DB", str(api.db_path))
    assert restore.main([str(backup)]) == 0
    titles = [c["value"] for c in api.pull("alice")["changes"] if c["field"] == "title"]
    assert titles == ["In the backup"]
    api.push("alice", ch("tasks", "kept", "title", "Edited", H2))
    assert [c["value"] for c in api.pull("alice", device)["changes"]] == ["Edited"]
    kept = sqlite3.connect(f"{api.db_path}.before-restore")
    assert kept.execute("SELECT COUNT(*) FROM fields WHERE entity_id = 'lost'").fetchone()[0] == 3
    kept.close()


def test_refuses_a_file_that_is_no_backup(tmp_path, monkeypatch, capsys):
    monkeypatch.setenv("LISTHAVEN_DB", str(tmp_path / "live.db"))
    (tmp_path / "x.db").write_text("not a database, just some text that is long enough")
    assert restore.main([str(tmp_path / "x.db")]) == 1
    assert restore.main([str(tmp_path / "missing.db")]) == 1
    assert not (tmp_path / "live.db").exists()
