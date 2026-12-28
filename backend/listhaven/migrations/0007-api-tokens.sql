-- API tokens: like sessions, only the SHA-256 of the token is stored. Times are ms.
CREATE TABLE api_tokens (
    id TEXT PRIMARY KEY,
    user_id TEXT NOT NULL,
    name TEXT NOT NULL,
    token_hash TEXT UNIQUE NOT NULL,
    read_only INTEGER NOT NULL DEFAULT 0,
    created_at INTEGER NOT NULL,
    last_used INTEGER
);
CREATE INDEX api_tokens_user ON api_tokens (user_id);
