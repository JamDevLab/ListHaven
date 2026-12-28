-- One link per account for a new password, made by an admin; a newer one replaces it. Only the hash is stored.
CREATE TABLE password_resets (
    user_id TEXT PRIMARY KEY,
    token_hash TEXT NOT NULL UNIQUE,
    expires_at INTEGER NOT NULL
);
