# Running the server

**English** · [Deutsch](server.de.md)

Needs Docker Engine with the Compose plugin.

```bash
curl -O https://raw.githubusercontent.com/JamDevLab/ListHaven/main/docker-compose.yml
docker compose up -d
docker compose logs listhaven   # shows the one-time setup code
```

Open http://localhost:8080, go to Options → Account & sync and create the first account with the setup code. Further accounts: Options → Server → Create invite link (only admins see this page; the first account is one).

## HTTPS and proxy

- **Other devices need HTTPS.** The login cookie is only sent over HTTPS (or to `localhost`), and installing the app as a PWA needs HTTPS too. Options:
  - **Tailscale** (simplest, nothing public): `tailscale serve --bg 8080` on this machine, then use the `https://….ts.net` address on your devices.
  - **Caddy** (public domain, automatic certificate): point the domain at this machine, open ports 80/443, then `LISTHAVEN_DOMAIN=lists.example.org docker compose --profile caddy up -d`.
- Opened over plain `http://<IP>` the app shows a note to use the HTTPS address: browsers turn off what it needs there.
- **Client addresses behind a proxy:** the sign-in limit counts wrong passwords per client address. ListHaven believes the address a proxy reports only when the proxy sits on this machine or in a Docker network (`172.16.0.0/12`). For a proxy elsewhere, set `LISTHAVEN_PROXY_IPS` to its address (comma-separated, networks allowed); otherwise all clients share the proxy's address and lock each other out. Keep the port bound to `127.0.0.1` as in the compose file, or reachable for the proxy only: a request sent straight to a published port can arrive with an address from the Docker network, and could then claim any client address and get around the limit.
- **Requests to your network:** every account can enter addresses for ntfy, webhooks and Web Push, and the server then calls them. Only `https://` works and redirects are not followed, but addresses in your home network are allowed, because ntfy often runs there. Give accounts only to people you would let into that network, or restrict the container's outgoing connections with a firewall.

## Update

- **Update:** make a backup (Options → Server → "Back up now"), then `docker compose pull && docker compose up -d`. Database changes run on their own at the start; there is no way back to an older version without the backup.
- **Android app and server:** update the server first, then install the new APK. App and server also work together in different versions, but new functions may need both to be up to date. The app says when one of them is behind. The web app updates itself from the server.
- **Building the image yourself:** clone the repository and run `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build`.

## Backup and restore

- **Data** lives in the Docker volume `listhaven-data`: one SQLite file, the photos and the automatic backups. Backup of the database while running: in a browser as main admin under Options → Server (asks for your password), or on the command line:
  ```bash
  docker compose exec listhaven python -c "import sqlite3; sqlite3.connect('/data/listhaven.db').backup(sqlite3.connect('/data/backup.db'))"
  docker compose cp listhaven:/data/backup.db ./listhaven-backup.db
  ```
  To restore, stop the app and put the file back as the database:
  ```bash
  docker compose stop listhaven
  docker compose run --rm --no-deps -v ./listhaven-backup.db:/backup.db:ro listhaven python -m listhaven.restore /backup.db
  docker compose start listhaven
  ```
  The database it replaces is kept as `/data/listhaven.db.before-restore`. Changes made after the backup stay on the devices that have them; other devices get them only when they are edited again.
- **Automatic backups:** every 24 hours the server puts a backup into `/data/backups` and keeps the newest 30 (`LISTHAVEN_BACKUP_HOURS`, `LISTHAVEN_BACKUP_KEEP`). The main admin sees them under Options → Server, and can make one by hand or download one there. They are in the same volume as the database and, like it, not encrypted: only a copy in another place helps against a broken disk. For that you can mount a folder of another disk and name it in `LISTHAVEN_BACKUP_DIR`; user 10001 must be able to write there. To restore one (stop the app before and start it afterwards, as above):
  ```bash
  docker compose run --rm --no-deps listhaven python -m listhaven.restore /data/backups/<file>
  ```
- **Photos** are files in `/data/photos`. Each account may store 500 MB (`LISTHAVEN_PHOTO_QUOTA_MB`). A photo is deleted a day after its task no longer has it. The automatic backups share one copy of every photo in `/data/backups/photos`, and restoring one brings its photos back. The single backup file from the browser or the command line has only the small previews. To keep the photos elsewhere too, copy the whole `/data/backups` folder.

## Accounts

- **Signing in:** the web app shows only the sign-in page until someone signs in; invite links work all the same. With `LISTHAVEN_REQUIRE_LOGIN=0` it can also be used without an account. Either way only people who are signed in reach the lists on the server: lists made without an account stay in the browser they were made in.
- **Admins:** the first account is the main admin. Under Options → Server the main admin can make other accounts admins and take the rights away again. Admins invite, lock and delete accounts and reset passwords, but only for accounts without admin rights. Backups are for the main admin alone, because they hold everybody's data. Nobody can lock or delete the main admin.
- **New accounts through list links:** `LISTHAVEN_OPEN_REGISTRATION=1`. A list owner then sets per link how many people without an account may sign up with it (default 1). Without it, list links only work for people who already have an account.
- **Signing in through your own provider (OpenID Connect):** works with Authentik, Authelia, Keycloak, Pocket ID and other providers that support the authorization code flow.
  1. Create a confidential client at the provider with the redirect address `https://lists.example.org/api/v1/auth/oidc/callback`.
  2. Set `LISTHAVEN_PUBLIC_URL`, `LISTHAVEN_OIDC_ISSUER`, `LISTHAVEN_OIDC_CLIENT_ID` and `LISTHAVEN_OIDC_CLIENT_SECRET`. The issuer must be an `https://` address, spelled exactly as in the provider's `/.well-known/openid-configuration`. `LISTHAVEN_OIDC_NAME` is the name on the button. The sign-in only works at the address in `LISTHAVEN_PUBLIC_URL`, because the provider sends everyone back there.
  3. Everyone links their account under Options → Account & sync. ListHaven never links accounts by name or email address.

  New people come in with an invite link and choose the provider there. They get an account without a password; an admin can create a link with which they set one. With `LISTHAVEN_OIDC_AUTO_CREATE=1` everyone who can sign in at the provider gets an account without an invite, so turn it on only if the provider lets in nobody but your own people. Signing in with a password always keeps working. Blocking someone at the provider does not sign them out here: lock the account in ListHaven too. In the Android app the provider opens in the browser, which then hands over to the app.
- **Forgotten password:** as admin, open Options → Server, click the three dots next to the account and then "Reset password" (asks for your own password). You get a link that works once within 24 hours; with it the person sets a new password. If you forgot your own admin password: `docker compose exec listhaven python -m listhaven.reset_password <name>` prints a new random password and signs the account out everywhere. Change it afterwards under Options → Account & sync → Password & devices.
- **Locking an account:** it is signed out everywhere, and its API tokens, CalDAV, reminders and links to lists stop. The data stays, only nobody gets in until you unlock it. What is already stored on a device can still be read there.
- **Deleting an account:** the account and all lists nobody else is in are deleted for good. Shared lists stay; if the account was the only owner, another member becomes the owner. Older backups still hold the data until they are replaced.
- **Deleted tasks and lists:** after 90 days the server removes them for good, on its side and with the next sync on all devices. It makes its daily backup first; if that fails, nothing is removed.

## Reminders

- **Reminders via ntfy:** set `LISTHAVEN_PUBLIC_URL=https://lists.example.org` (the address your devices use). Each account can enter an `https://` ntfy topic URL under Options → Reminders. The server checks every minute and sends due reminders, and again every 24 hours until the task is done; with the public address the message links to the task and has Done/Later buttons (Done is not offered for repeating tasks). Without it the message is plain text. For a protected topic, add an access token or a user name and password below the address. The server keeps them in its database, so they are also in your database backup; they are sent only to the server of that address, and other devices cannot read them.
- **Reminders via webhook:** under Options → Reminders, each account can also enter an `https://` address that receives due reminders as a JSON POST: `title` (task), `message` (list), `taskId`, `listId`, and with `LISTHAVEN_PUBLIC_URL` also `url` (opens the task), `doneUrl` and `laterUrl` (a POST ticks the task or moves the reminder by an hour; `doneUrl` is null for repeating tasks). Gotify works directly with `https://<gotify>/message?token=<app token>`; for others use n8n, Node-RED or Home Assistant in between. The address syncs to your devices, including a token in it.
- **Web Push (browser and installed PWA):** needs HTTPS. The server creates its VAPID key pair on first start and keeps it in the database (do not delete it, or devices must subscribe again). Set `LISTHAVEN_VAPID_SUBJECT=mailto:you@example.org` as the contact for push services (default `mailto:admin@localhost`; some services reject that). Each device turns it on under Options → Reminders. On iOS this only works for the app added to the Home Screen.
