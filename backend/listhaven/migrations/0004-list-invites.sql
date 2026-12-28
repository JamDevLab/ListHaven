-- Invite links of a list. Like account invites, only the SHA-256 of the token is stored.
CREATE TABLE list_invites (
    id TEXT PRIMARY KEY,
    token_hash TEXT UNIQUE NOT NULL,
    list_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('editor', 'viewer')),
    created_by TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    expires_at INTEGER NOT NULL,
    registrations_left INTEGER NOT NULL,
    revoked_at INTEGER
);
CREATE INDEX list_invites_list ON list_invites (list_id);
