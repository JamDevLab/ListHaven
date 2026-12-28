# ListHaven

Self-hosted, local-first todo and shopping lists: web app (Svelte 5), server (FastAPI, SQLite), Android app (Capacitor).

## Commands

```bash
cd backend && .venv/bin/pytest                      # server
cd frontend && npm run check && npm test            # types and unit tests
cd frontend && npm run test:e2e                     # built app in Chrome against a real server
sh tools/check-version.sh                           # the three version numbers agree
```

## Structure

- `frontend/src/sync/`, `backend/listhaven/sync/`: the same merge rules twice; `shared/sync-vectors/` tests both sides.
- `frontend/src/listtypes/`: list types are data (ADR 0001); grouping, reset and suggestions are pure functions.
- `frontend/src/tasks/`, `lists/`: all writes go through these stores, so every change is recorded for the sync.
- `backend/listhaven/{rest,caldav,addons}`: write through the push path of `sync/store.py`, never straight into `fields`.
- Words: `GLOSSARY.md`. Decisions: `docs/adr/`.

## Must not break

- Field names, the HLC format and `seq` order: devices in use hold them, and old app versions keep syncing.
- Migrations are only added, never changed.
- Package ID `de.jamdevlab.listhaven` and the release key: a change makes updates impossible.
- Stored option values of list types (German category names, unit keys): change labels, not values.
- Entry point group `listhaven.addons` and the environment variables in the README.

## Decisions

- AGPL-3.0-or-later: network service. No CLA, no code of conduct.
- Repeating tasks are computed only in the app; the server refuses to tick them.
