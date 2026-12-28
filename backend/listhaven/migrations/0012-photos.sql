-- The large photo of a task; its small preview is in the task (attrs.photo). `file` is the name in the photo folder,
-- made by the server. The list is part of the key: an id seen elsewhere neither gives access nor can be taken.
CREATE TABLE photos (
  list_id TEXT NOT NULL,
  id TEXT NOT NULL,
  file TEXT NOT NULL UNIQUE,
  user_id TEXT NOT NULL,
  bytes INTEGER NOT NULL,
  unused_since INTEGER,
  PRIMARY KEY (list_id, id)
) WITHOUT ROWID;
CREATE INDEX photos_user ON photos (user_id);
