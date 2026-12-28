# Den Server betreiben

[English](server.md) · **Deutsch**

Braucht Docker Engine mit dem Compose-Plugin.

```bash
curl -O https://raw.githubusercontent.com/JamDevLab/ListHaven/main/docker-compose.yml
docker compose up -d
docker compose logs listhaven   # zeigt den einmaligen Einrichtungscode
```

http://localhost:8080 öffnen, unter Optionen → Konto & Sync mit dem Einrichtungscode das erste Konto anlegen. Weitere Konten: Optionen → Server → Einladungslink erstellen (diese Seite sehen nur Admins; das erste Konto ist einer).

## HTTPS und Proxy

- **Andere Geräte brauchen HTTPS.** Das Login-Cookie wird nur über HTTPS (oder an `localhost`) gesendet, und auch die Installation als PWA braucht HTTPS. Möglichkeiten:
  - **Tailscale** (am einfachsten, nichts öffentlich): auf diesem Rechner `tailscale serve --bg 8080`, dann auf den Geräten die `https://….ts.net`-Adresse nutzen.
  - **Caddy** (öffentliche Domain, Zertifikat automatisch): Domain auf diesen Rechner zeigen lassen, Ports 80/443 öffnen, dann `LISTHAVEN_DOMAIN=listen.example.org docker compose --profile caddy up -d`.
- Über `http://<IP>` ohne HTTPS zeigt die App einen Hinweis auf die HTTPS-Adresse: Der Browser schaltet dort ab, was sie braucht.
- **Client-Adressen hinter einem Proxy:** Die Anmeldesperre zählt falsche Passwörter pro Client-Adresse. ListHaven glaubt der Adresse, die ein Proxy meldet, nur wenn der Proxy auf diesem Rechner oder in einem Docker-Netz (`172.16.0.0/12`) läuft. Steht dein Proxy woanders, trage seine Adresse in `LISTHAVEN_PROXY_IPS` ein (mit Komma getrennt, Netze erlaubt); sonst teilen sich alle Clients die Adresse des Proxys und sperren sich gegenseitig aus. Lass den Port wie in der Compose-Datei an `127.0.0.1` gebunden oder nur für den Proxy erreichbar: Eine Anfrage direkt an einen veröffentlichten Port kann mit einer Adresse aus dem Docker-Netz ankommen, dann jede beliebige Client-Adresse angeben und so die Sperre umgehen.
- **Anfragen in dein Netz:** Jedes Konto kann Adressen für ntfy, Webhooks und Web Push eintragen, und der Server ruft sie dann auf. Es geht nur `https://`, und Weiterleitungen folgt er nicht. Adressen im Heimnetz sind aber erlaubt, weil ntfy oft dort läuft. Gib Konten nur Leuten, die du auch in dieses Netz lassen würdest, oder begrenze die ausgehenden Verbindungen des Containers mit einer Firewall.

## Update

- **Update:** Backup machen (Optionen → Server → „Jetzt Backup machen“), dann `docker compose pull && docker compose up -d`. Die Datenbank passt sich beim Start selbst an; ohne das Backup gibt es keinen Weg zurück zu einer älteren Version.
- **Android-App und Server:** Aktualisiere zuerst den Server und installiere danach die neue APK. App und Server arbeiten auch mit verschiedenen Versionen zusammen, neue Funktionen brauchen aber manchmal beide auf dem neuen Stand. Die App meldet, wenn eine Seite älter ist. Die Web-App aktualisiert sich selbst vom Server.
- **Das Image selbst bauen:** das Repository klonen und `docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build` ausführen.

## Backup und Zurückspielen

- **Daten** liegen im Docker-Volume `listhaven-data`: eine SQLite-Datei, die Fotos und die automatischen Backups. Backup der Datenbank im laufenden Betrieb: im Browser als Hauptadmin unter Optionen → Server (fragt nach deinem Passwort) oder auf der Kommandozeile:
  ```bash
  docker compose exec listhaven python -c "import sqlite3; sqlite3.connect('/data/listhaven.db').backup(sqlite3.connect('/data/backup.db'))"
  docker compose cp listhaven:/data/backup.db ./listhaven-backup.db
  ```
  Zum Zurückspielen die App anhalten und die Datei wieder als Datenbank einsetzen:
  ```bash
  docker compose stop listhaven
  docker compose run --rm --no-deps -v ./listhaven-backup.db:/backup.db:ro listhaven python -m listhaven.restore /backup.db
  docker compose start listhaven
  ```
  Die ersetzte Datenbank bleibt als `/data/listhaven.db.before-restore` erhalten. Änderungen, die nach dem Backup entstanden sind, bleiben auf den Geräten, die sie haben; andere Geräte bekommen sie erst, wenn sie dort noch einmal bearbeitet werden.
- **Automatische Backups:** Der Server legt alle 24 Stunden ein Backup in `/data/backups` ab und behält die neuesten 30 (`LISTHAVEN_BACKUP_HOURS`, `LISTHAVEN_BACKUP_KEEP`). Der Hauptadmin sieht sie unter Optionen → Server, macht dort von Hand eins oder lädt eins herunter. Sie liegen im selben Volume wie die Datenbank und sind wie sie nicht verschlüsselt: Gegen eine kaputte Festplatte hilft nur eine Kopie an einem anderen Ort. Dafür kannst du einen Ordner einer anderen Festplatte einhängen und in `LISTHAVEN_BACKUP_DIR` angeben; der Benutzer 10001 muss darin schreiben dürfen. Eins davon spielst du so zurück (App vorher anhalten und danach wieder starten wie oben):
  ```bash
  docker compose run --rm --no-deps listhaven python -m listhaven.restore /data/backups/<Datei>
  ```
- **Fotos** liegen als Dateien in `/data/photos`. Jedes Konto darf 500 MB speichern (`LISTHAVEN_PHOTO_QUOTA_MB`). Ein Foto wird einen Tag, nachdem seine Aufgabe es nicht mehr hat, gelöscht. Die automatischen Backups teilen sich eine Kopie jedes Fotos in `/data/backups/photos`; beim Zurückspielen kommen die Fotos mit. In der einzelnen Backup-Datei aus dem Browser oder von der Kommandozeile stehen nur die kleinen Vorschauen. Willst du die Fotos auch woanders sichern, kopiere den ganzen Ordner `/data/backups`.

## Konten

- **Anmeldung:** Die Web-App zeigt nur die Anmeldung, bis sich jemand anmeldet; Einladungslinks funktionieren trotzdem. Mit `LISTHAVEN_REQUIRE_LOGIN=0` lässt sie sich auch ohne Konto benutzen. An die Listen auf dem Server kommt in beiden Fällen nur, wer angemeldet ist: Listen ohne Konto bleiben in dem Browser, in dem sie entstanden sind.
- **Admins:** Das erste Konto ist der Hauptadmin. Unter Optionen → Server kann der Hauptadmin andere Konten zu Admins machen und ihnen die Rechte wieder entziehen. Admins laden ein, sperren und löschen Konten und setzen Passwörter zurück, aber nur bei Konten ohne Adminrechte. Backups gibt es nur für den Hauptadmin, weil darin die Daten aller Personen stehen. Den Hauptadmin kann niemand sperren oder löschen.
- **Neue Konten über Listen-Links:** `LISTHAVEN_OPEN_REGISTRATION=1`. Der Besitzer einer Liste legt dann pro Link fest, wie viele Leute ohne Konto sich darüber anmelden dürfen (Standard 1). Ohne die Einstellung funktionieren Listen-Links nur für Leute, die schon ein Konto haben.
- **Anmeldung über deinen eigenen Anbieter (OpenID Connect):** funktioniert mit Authentik, Authelia, Keycloak, Pocket ID und anderen Anbietern, die den Authorization Code Flow unterstützen.
  1. Lege beim Anbieter einen vertraulichen Client (confidential) mit der Rücksprungadresse `https://listen.example.org/api/v1/auth/oidc/callback` an.
  2. Setze `LISTHAVEN_PUBLIC_URL`, `LISTHAVEN_OIDC_ISSUER`, `LISTHAVEN_OIDC_CLIENT_ID` und `LISTHAVEN_OIDC_CLIENT_SECRET`. Der Issuer muss eine `https://`-Adresse sein und genau so geschrieben wie in der `/.well-known/openid-configuration` des Anbieters. `LISTHAVEN_OIDC_NAME` ist der Name auf dem Knopf. Die Anmeldung klappt nur unter der Adresse aus `LISTHAVEN_PUBLIC_URL`, weil der Anbieter alle dorthin zurückschickt.
  3. Jeder verknüpft sein Konto unter Optionen → Konto & Sync. ListHaven verknüpft nie anhand von Name oder E-Mail-Adresse.

  Neue Personen kommen über einen Einladungslink und wählen dort den Anbieter. Sie bekommen ein Konto ohne Passwort; ein Admin kann einen Link erstellen, mit dem sie eins festlegen. Mit `LISTHAVEN_OIDC_AUTO_CREATE=1` bekommt jeder, der sich beim Anbieter anmelden kann, auch ohne Einladung ein Konto. Schalte das nur ein, wenn der Anbieter ausschließlich deine eigenen Leute hereinlässt. Die Anmeldung mit Passwort funktioniert immer weiter. Wer beim Anbieter gesperrt wird, bleibt hier angemeldet: Sperre das Konto auch in ListHaven. In der Android-App öffnet sich der Anbieter im Browser, der danach an die App übergibt.
- **Passwort vergessen:** Öffne als Admin Optionen → Server, klicke auf die drei Punkte neben dem Konto und dann auf „Passwort zurücksetzen“ (fragt nach deinem eigenen Passwort). Du bekommst einen Link, der einmal und 24 Stunden lang gilt; damit legt die Person ein neues Passwort fest. Hast du dein eigenes Admin-Passwort vergessen: `docker compose exec listhaven python -m listhaven.reset_password <Name>` zeigt ein neues Zufallspasswort und meldet das Konto überall ab. Ändere es danach unter Optionen → Konto & Sync → Passwort & Geräte.
- **Konto sperren:** Das Konto wird überall abgemeldet, und API-Tokens, CalDAV, Erinnerungen und seine Links zu Listen hören auf. Die Daten bleiben, bis zum Entsperren kommt nur niemand hinein. Was schon auf einem Gerät gespeichert ist, bleibt dort lesbar.
- **Konto löschen:** Das Konto und alle Listen, in denen sonst niemand ist, werden endgültig gelöscht. Geteilte Listen bleiben; war das Konto der einzige Besitzer, wird ein anderes Mitglied Besitzer. In älteren Backups stehen die Daten noch, bis diese ersetzt sind.
- **Gelöschte Aufgaben und Listen:** Der Server entfernt sie nach 90 Tagen endgültig, bei sich und beim nächsten Abgleich auf allen Geräten. Vorher macht er sein tägliches Backup; klappt das nicht, wird auch nichts entfernt.

## Erinnerungen

- **Erinnerungen über ntfy:** `LISTHAVEN_PUBLIC_URL=https://listen.example.org` setzen (die Adresse, die deine Geräte benutzen). Jedes Konto kann unter Optionen → Erinnerungen eine `https://`-Adresse eines ntfy-Topics eintragen. Der Server prüft jede Minute und sendet fällige Erinnerungen, danach alle 24 Stunden wieder, bis die Aufgabe erledigt ist; mit der öffentlichen Adresse führt die Nachricht zur Aufgabe und hat die Knöpfe Erledigt und Später (Erledigt nicht bei Aufgaben mit Wiederholung). Für ein geschütztes Topic trägst du unter der Adresse ein Zugriffstoken oder Benutzername und Passwort ein. Der Server speichert sie in seiner Datenbank, sie stehen also auch in deren Backup; er sendet sie nur an den Server dieser Adresse, und andere Geräte können sie nicht auslesen.
- **Erinnerungen über Webhook:** Unter Optionen → Erinnerungen kann jedes Konto auch eine `https://`-Adresse eintragen, die fällige Erinnerungen als JSON per POST bekommt: `title` (Aufgabe), `message` (Liste), `taskId`, `listId` und mit `LISTHAVEN_PUBLIC_URL` auch `url` (öffnet die Aufgabe), `doneUrl` und `laterUrl` (ein POST hakt die Aufgabe ab oder verschiebt die Erinnerung um eine Stunde; `doneUrl` ist bei Aufgaben mit Wiederholung null). Gotify geht direkt mit `https://<gotify>/message?token=<App-Token>`; für andere Dienste nimm n8n, Node-RED oder Home Assistant dazwischen. Die Adresse wird auf deine Geräte synchronisiert, auch ein Token darin.
- **Web Push (Browser und installierte PWA):** braucht HTTPS. Der Server legt sein Schlüsselpaar beim ersten Start an und speichert es in der Datenbank (nicht löschen, sonst müssen sich alle Geräte neu anmelden). `LISTHAVEN_VAPID_SUBJECT=mailto:du@example.org` setzt den Kontakt für die Push-Dienste (Standard `mailto:admin@localhost`; manche Dienste lehnen ihn ab). Jedes Gerät schaltet es unter Optionen → Erinnerungen ein; auf iOS nur bei der App auf dem Home-Bildschirm.
