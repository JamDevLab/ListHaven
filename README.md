<div align="center">

<img src="docs/icon.svg" width="96" alt="">

# ListHaven

### Todo and shopping lists that stay yours

**English** · [Deutsch](README.de.md)

[![Release](https://badgen.net/github/tag/JamDevLab/ListHaven?label=release)](https://github.com/JamDevLab/ListHaven/releases/latest)
[![License: AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue)](LICENSE)
[![CI](https://github.com/JamDevLab/ListHaven/actions/workflows/ci.yml/badge.svg)](https://github.com/JamDevLab/ListHaven/actions/workflows/ci.yml)

</div>

ListHaven is an app for tasks and shopping lists that you host yourself. Every device keeps a full copy, so it works without a network and syncs when your server is reachable. Use it in the browser, as an installed web app (also on iOS) or as an Android app, alone or with lists you share.

![A shopping list grouped by category](docs/screenshots/en/shopping-wide-light.png)

<p align="center">
  <img src="docs/screenshots/en/tasks-narrow-dark.png" width="30%" alt="Tasks with tags and due dates on a phone">
  <img src="docs/screenshots/en/shopping-narrow-dark.png" width="30%" alt="A shopping list on a phone">
  <img src="docs/screenshots/en/calendar-narrow-dark.png" width="30%" alt="The calendar on a phone">
</p>

> **Status:** early version (0.x). The tests run automatically, but keep backups.

## Features

- **Offline first:** add, tick and edit without a network. Changes on several devices are merged field by field; the last change wins.
- **List types:** todo, shopping, checklist, routine, packing and reading/watch lists, a collection that shows its entries as photo tiles, and a board with up to six columns that you name yourself (To do, In progress and Done to start with). Routines uncheck themselves daily or weekly.
- **Shopping:** quantities read from the text ("1½ kg flour"), icons, your own categories in the order of your store, suggestions from what you bought before.
- **Tasks:** subtasks, notes, a photo, stars, due dates with time, repeat. A date in the title is recognized ("Dentist tomorrow at 4pm"). In a shared list, a task can be assigned to one person, and Today shows only what is yours or nobody's. Sort by dragging, move tasks to another list. Coloured tags per list.
- **Across all lists:** Today shows what is overdue, due today and due in the next 7 days. Search finds titles and notes, also offline, and can be narrowed to a list or to tags.
- **Sharing:** invite links per list, with editors and viewers. Changes show on other devices within about a second.
- **Reminders:** a task rings when it is due (at 9:00 if it has no time) and again every day until it is ticked or moved. They come as local notifications in the Android app (also offline), Web Push in the browser, ntfy, or a webhook (e.g. Gotify).
- **Sign-in:** name and password, or your own OpenID Connect provider such as Authentik, Authelia or Keycloak.
- **Android extras:** share text or a link from another app into a list. With an account the app also syncs while it is closed, so a reminder set on the PC rings on the phone. Android decides when that happens, at best every 15 minutes.
- **Android widgets:** Today or one list on the home screen, to tick off there, and a button for a new task. All three can be resized.
- **Calendar:** due tasks of all lists by month or week. The Android app can also show them in the phone's calendar app.
- **Backup without a server:** all lists as one file, to import on another device. The Android app also saves one every day you open it, in a folder you choose.
- **Large lists:** stays fast with 10,000 tasks in one list.
- **Connections:** CalDAV for Tasks.org and Thunderbird, a REST API with tokens, server add-ons in Python, import from Google Tasks, Todoist and CSV files. You can also paste text or read a CSV file into a new or existing list, one entry per line.
- English and German, light and dark.

## List types in pictures

<details>
<summary>Show pictures: board, routine, packing list, checklist, reading and watch list, collection</summary>

A board in the browser:

![A board with the columns To do, In progress and Done](docs/screenshots/en/board-wide-light.png)

A routine, a packing list and a checklist on a phone. Ticked steps of a routine or checklist stay in their place until the list is reset:

<p align="center">
  <img src="docs/screenshots/en/routine-narrow-dark.png" width="30%" alt="A morning routine with two of five steps done">
  <img src="docs/screenshots/en/packing-narrow-dark.png" width="30%" alt="A packing list grouped by category">
  <img src="docs/screenshots/en/checklist-narrow-dark.png" width="30%" alt="A checklist with two items ticked">
</p>

A reading and watch list, grouped by kind:

![A list with books, films and a podcast](docs/screenshots/en/media-wide-light.png)

A collection. You can add several photos at once:

![A collection of places, shown as photo tiles](docs/screenshots/en/collection-wide-light.png)

</details>

## Privacy

- No ads, no tracking, no analytics. Without an account the data stays on the device; with one it goes only to your own server.
- Outside services are used only if you turn them on: ntfy, the push service of your browser (Web Push), webhooks.
- The server stores your lists unencrypted: whoever runs it can read them. Backup files are not encrypted either.

## Quick start

Needs Docker Engine with the Compose plugin. Create an empty folder with this `docker-compose.yml`:

```yaml
services:
  listhaven:
    image: ghcr.io/jamdevlab/listhaven:latest  # or a fixed version
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8000"                  # only this machine; other devices use HTTPS
    volumes:
      - listhaven-data:/data                   # the database, photos and backups
    environment:
      TZ: Europe/Berlin                        # your time zone, for CalDAV
      # LISTHAVEN_PUBLIC_URL: https://lists.example.org  # address your devices use
    # Hardening: only /data and /tmp are writable, no Linux capabilities
    read_only: true
    tmpfs:
      - /tmp
    cap_drop:
      - ALL
    security_opt:
      - no-new-privileges:true

volumes:
  listhaven-data:
```

Start it:

```bash
docker compose up -d
docker compose logs listhaven   # shows the one-time setup code
```

Open http://localhost:8080, go to Options → Account & sync and create the first account with the setup code. **Other devices need HTTPS**, for example through Tailscale or the included Caddy: see [Running the server](docs/server.md).

**Web app on phone or computer:** open your server's `https://` address in the browser and choose "Install app" (on iOS: Share → Add to Home Screen). Installed with Chrome or Edge, it also appears in the share menu. It needs your own domain with a certificate or a Tailscale address (`https://….ts.net`). Over `http://` with an IP address, browsers allow neither installing it nor offline use or notifications.

**Android** (8 or newer)**:** install the APK from the [releases page](https://github.com/JamDevLab/ListHaven/releases/latest), then enter your server's address (`https://…`) under Options → Account & sync.

## Configuration

Set these under `environment` in `docker-compose.yml`. The [docker-compose.yml of this repository](docker-compose.yml) already lists them all, reads the values from an `.env` file next to it (template: [.env.example](.env.example)) and includes Caddy for HTTPS.

| Variable | Default | Meaning |
|---|---|---|
| `LISTHAVEN_PUBLIC_URL` | empty | Address your devices use; links and buttons in ntfy and webhook reminders |
| `LISTHAVEN_REQUIRE_LOGIN` | `1` | The web app shows only the sign-in page until someone signs in. `0`: it can also be used without an account |
| `LISTHAVEN_BACKUP_KEEP` | `30` | This many automatic backups stay; `0` turns them off |
| `LISTHAVEN_BACKUP_HOURS` | `24` | Hours between two automatic backups |
| `LISTHAVEN_BACKUP_DIR` | `/data/backups` | Folder for the automatic backups |
| `LISTHAVEN_PHOTO_QUOTA_MB` | `500` | Room for photos per account in MB; `0` allows none |
| `LISTHAVEN_OPEN_REGISTRATION` | `0` | `1`: list links may create a limited number of accounts |
| `LISTHAVEN_OIDC_ISSUER`, `LISTHAVEN_OIDC_CLIENT_ID`, `LISTHAVEN_OIDC_CLIENT_SECRET` | empty | Sign in through your own OpenID Connect provider ([setup](docs/server.md#accounts)); also needs `LISTHAVEN_PUBLIC_URL` |
| `LISTHAVEN_OIDC_NAME` | `OpenID Connect` | Name of the provider on the button |
| `LISTHAVEN_OIDC_AUTO_CREATE` | `0` | `1`: everyone who can sign in at the provider gets an account |
| `LISTHAVEN_PROXY_IPS` | this machine and Docker networks | Address of a reverse proxy that runs elsewhere (without the compose file of this repository: `FORWARDED_ALLOW_IPS`) |
| `LISTHAVEN_VAPID_SUBJECT` | placeholder | Contact for push services (`mailto:` or `https:`) |
| `LISTHAVEN_DOMAIN` | `localhost` | Domain for the included Caddy (`--profile caddy`) |
| `TZ` | `Europe/Berlin` | Your time zone, for CalDAV |

## Documentation

- [Running the server](docs/server.md): HTTPS, backup and restore, reminders, forgotten password, updates
- [REST API, add-ons and CalDAV](docs/integrations.md)
- [Building the Android app](docs/android-build.md)
- [Glossary](GLOSSARY.md) and [design decisions](docs/adr)

**Known limits:** repeating tasks can be ticked only in the app, not through the API. A monthly repeat on the 31st stays on the 28th after February. Importing the same Google Tasks or CSV file twice adds the lists twice.

## Development

Needs Node.js 22 or newer and Python 3.12 or newer.

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt -e '.[dev]' -e ../addons/listhaven-webhook
.venv/bin/pytest
.venv/bin/uvicorn --factory listhaven.app:create_app   # API on port 8000
```

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, uses the API on port 8000
npm run check      # type check
npm test           # unit tests
npm run test:e2e   # end-to-end tests in Google Chrome, need the backend .venv
```

- **Screenshots:** `cd frontend && node ../tools/make-screenshots.mjs`, then `node tools/make-social.mjs` for the social preview.
- **Release:** set the same version in `backend/pyproject.toml`, `frontend/package.json` and `android/app/build.gradle` (check with `sh tools/check-version.sh`), date the section in both changelogs, push the tag `vX.Y.Z`.

## Contributing

Issues and pull requests are welcome, see [CONTRIBUTING.md](CONTRIBUTING.md). Please report security issues privately as described in [SECURITY.md](SECURITY.md).

## AI assistance

This project was developed with the help of AI tools (Claude by Anthropic). The maintainer set the requirements, made the design decisions and reviewed and tested the results. The code is covered by automated tests (`pytest`, `npm test`, `npm run test:e2e`) but has not been independently audited. Review it yourself, or have it reviewed, before you trust it with sensitive data. Please report bugs as an issue and security vulnerabilities privately (see [SECURITY.md](SECURITY.md)).

## License

ListHaven is licensed under the [GNU Affero General Public License v3.0 or later](LICENSE) (AGPL-3.0-or-later) and comes without warranty (sections 15 and 16). Copyright (C) 2026 JamDevLab. Third-party components: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Google Tasks, Todoist, Thunderbird, Tailscale and other product names are trademarks of their owners. ListHaven is not affiliated with or endorsed by them.
