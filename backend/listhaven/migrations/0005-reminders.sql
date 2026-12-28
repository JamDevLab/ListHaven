-- A reminder fires once per remindAt value.
CREATE TABLE reminders_sent (
    reminder_id TEXT NOT NULL,
    remind_at INTEGER NOT NULL,
    PRIMARY KEY (reminder_id, remind_at)
);
-- Buttons in a notification: like sessions, only the SHA-256 of the token is stored. One reminder, one user.
CREATE TABLE action_tokens (
    token_hash TEXT PRIMARY KEY,
    reminder_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    expires_at INTEGER NOT NULL
);
