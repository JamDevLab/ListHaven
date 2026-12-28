CREATE TABLE users (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
);

-- Access lives only here, never in synced fields.
CREATE TABLE lists (
    id TEXT PRIMARY KEY,
    created_at INTEGER NOT NULL
);

CREATE TABLE memberships (
    list_id TEXT NOT NULL,
    user_id TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('owner', 'editor', 'viewer')),
    PRIMARY KEY (list_id, user_id)
);
CREATE INDEX memberships_user ON memberships (user_id);

-- One row per synced field (ADR 0004). value is JSON text.
CREATE TABLE fields (
    entity TEXT NOT NULL,
    entity_id TEXT NOT NULL,
    field TEXT NOT NULL,
    value TEXT NOT NULL,
    hlc TEXT NOT NULL,
    scope_list_id TEXT,
    scope_user_id TEXT,
    seq INTEGER NOT NULL UNIQUE,
    PRIMARY KEY (entity, entity_id, field),
    CHECK ((scope_list_id IS NULL) != (scope_user_id IS NULL))
);
CREATE INDEX fields_list_seq ON fields (scope_list_id, seq);
CREATE INDEX fields_user_seq ON fields (scope_user_id, seq);
