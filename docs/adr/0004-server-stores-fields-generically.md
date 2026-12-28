# The server stores synced data as generic fields, not one table per entity

The server keeps one row per synced field (entity, entity id, field, value, HLC, origin, server_seq) plus the `list_id` (or owning user for per-user rows) that authorization filters on. The server does not need to know the client's schema: new list types, `attrs` keys and columns need no server migration, and push/pull/merge is the same code for every entity. The cost is that server-side features (auto-delete of done tasks, reminders, search) query fields with self-joins or JSON instead of plain columns; at household sizes that is cheap, and typed read tables can be added later without changing the sync protocol.

**Considered options:** one typed table per entity plus a change log: more code and a migration for every new field, for no gain while the server only relays data.
