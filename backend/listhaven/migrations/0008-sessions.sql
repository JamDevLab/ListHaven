-- Sessions can be listed and ended one by one. `device` is the user agent at sign-in.
ALTER TABLE sessions ADD COLUMN id TEXT;
ALTER TABLE sessions ADD COLUMN device TEXT;
UPDATE sessions SET id = lower(hex(randomblob(16)));
CREATE UNIQUE INDEX sessions_id ON sessions (id);

-- Web Push ends with the session that turned it on (sign-out, "sign out this device", new password, expiry).
ALTER TABLE push_subs ADD COLUMN session_hash TEXT;
CREATE TRIGGER sessions_push AFTER DELETE ON sessions BEGIN
    DELETE FROM push_subs WHERE session_hash = OLD.token_hash;
END;

-- A failed delivery is tried again: `pending` holds the JSON list of targets still to reach, NULL when finished.
ALTER TABLE reminders_sent ADD COLUMN pending TEXT;
ALTER TABLE reminders_sent ADD COLUMN tries INTEGER NOT NULL DEFAULT 1;
