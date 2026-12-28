-- A name the user gave a device; without one the app shows what the user agent says.
ALTER TABLE sessions ADD COLUMN name TEXT;

-- Sign-in for a protected ntfy topic. The server has to send it, so it cannot be a hash. It is never handed out
-- again and goes only to `origin`: a changed topic address must not carry it to another server.
CREATE TABLE ntfy_auth (
    user_id TEXT PRIMARY KEY,
    origin TEXT NOT NULL,
    header TEXT NOT NULL
);
