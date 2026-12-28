-- A task that moved out of a list: members of that list learn it through the pull (seq is shared with fields.seq).
CREATE TABLE departures (
    seq INTEGER PRIMARY KEY,
    list_id TEXT NOT NULL,
    entity_id TEXT NOT NULL
);
CREATE INDEX departures_list_seq ON departures (list_id, seq);
