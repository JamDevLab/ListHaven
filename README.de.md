<div align="center">

<img src="docs/icon.svg" width="96" alt="">

# ListHaven

### Aufgaben- und Einkaufslisten, die dir gehören

[English](README.md) · **Deutsch**

[![Release](https://badgen.net/github/tag/JamDevLab/ListHaven?label=release)](https://github.com/JamDevLab/ListHaven/releases/latest)
[![Lizenz: AGPL-3.0-or-later](https://img.shields.io/badge/License-AGPL--3.0--or--later-blue)](LICENSE)
[![CI](https://github.com/JamDevLab/ListHaven/actions/workflows/ci.yml/badge.svg)](https://github.com/JamDevLab/ListHaven/actions/workflows/ci.yml)

</div>

ListHaven ist eine App für Aufgaben und Einkaufslisten, die du selbst hostest. Jedes Gerät hat eine vollständige Kopie. Deshalb funktioniert die App ohne Netz und gleicht sich ab, sobald dein Server erreichbar ist. Du nutzt sie im Browser, als installierte Web-App (auch auf iOS) oder als Android-App, allein oder mit geteilten Listen.

![Eine Einkaufsliste, nach Kategorien sortiert](docs/screenshots/de/shopping-wide-light.png)

<p align="center">
  <img src="docs/screenshots/de/tasks-narrow-dark.png" width="30%" alt="Aufgaben mit Tags und Fälligkeiten am Handy">
  <img src="docs/screenshots/de/shopping-narrow-dark.png" width="30%" alt="Eine Einkaufsliste am Handy">
  <img src="docs/screenshots/de/calendar-narrow-dark.png" width="30%" alt="Der Kalender am Handy">
</p>

> **Status:** frühe Version (0.x). Die Tests laufen automatisch, mach aber trotzdem Backups.

## Funktionen

- **Offline zuerst:** ohne Netz hinzufügen, abhaken und bearbeiten. Änderungen mehrerer Geräte werden Feld für Feld zusammengeführt; die letzte Änderung gewinnt.
- **Listentypen:** Aufgaben, Einkauf, Checkliste, Routine, Packliste, Lese-/Watchliste, eine Sammlung mit Fotokacheln und ein Board mit bis zu sechs Spalten, die du selbst benennst (am Anfang Offen, In Arbeit und Erledigt). Routinen setzen sich täglich oder wöchentlich selbst zurück.
- **Einkaufen:** Mengen direkt aus dem Text („1½ kg Mehl“), Symbole, eigene Kategorien in der Reihenfolge deines Ladens, Vorschläge aus früheren Einkäufen.
- **Aufgaben:** Unteraufgaben, Notizen, ein Foto, Sterne, Fälligkeit mit Uhrzeit, Wiederholung. Ein Datum im Titel wird erkannt („Zahnarzt morgen 16 Uhr“). In einer geteilten Liste lässt sich eine Aufgabe einer Person zuweisen; „Heute“ zeigt nur, was dir oder niemandem gehört. Sortieren durch Ziehen, Verschieben in andere Listen. Farbige Tags pro Liste.
- **Über alle Listen:** „Heute“ zeigt Überfälliges, Heutiges und die nächsten 7 Tage. Die Suche findet Titel und Notizen, auch offline, und lässt sich auf eine Liste oder auf Tags eingrenzen.
- **Teilen:** Einladungslinks pro Liste, mit Bearbeitern und Betrachtern. Änderungen erscheinen auf anderen Geräten in etwa einer Sekunde.
- **Erinnerungen:** Eine Aufgabe klingelt, wenn sie fällig ist (ohne Uhrzeit um 9:00), und danach jeden Tag wieder, bis sie abgehakt oder verschoben ist. Sie kommen als lokale Benachrichtigungen in der Android-App (auch offline), Web Push im Browser, ntfy oder ein Webhook (z. B. Gotify).
- **Anmeldung:** Name und Passwort oder dein eigener OpenID-Connect-Anbieter wie Authentik, Authelia oder Keycloak.
- **Extras unter Android:** Text oder einen Link aus einer anderen App in eine Liste teilen. Mit Konto gleicht sich die App auch ab, wenn sie geschlossen ist. So klingelt eine Erinnerung vom PC auch am Handy. Wann das passiert, entscheidet Android, frühestens alle 15 Minuten.
- **Widgets unter Android:** Heute oder eine Liste auf dem Startbildschirm, dort auch zum Abhaken, und ein Knopf für eine neue Aufgabe. Alle drei lassen sich in der Größe ändern.
- **Kalender:** fällige Aufgaben aller Listen nach Monat oder Woche. Die Android-App zeigt sie auf Wunsch auch in der Kalender-App des Handys.
- **Backup ohne Server:** alle Listen als eine Datei, die du auf einem anderen Gerät importieren kannst. Die Android-App speichert außerdem an jedem Tag, an dem du sie öffnest, eine Datei in einem Ordner deiner Wahl.
- **Große Listen:** bleibt auch mit 10.000 Aufgaben in einer Liste schnell.
- **Verbindungen:** CalDAV für Tasks.org und Thunderbird, REST-API mit Tokens, Server-Add-ons in Python, Import aus Google Tasks, Todoist und CSV-Dateien. Text und CSV-Dateien lassen sich auch in neue und bestehende Listen einfügen, ein Eintrag pro Zeile.
- Deutsch und Englisch, hell und dunkel.

## Listentypen in Bildern

<details>
<summary>Bilder zeigen: Board, Routine, Packliste, Checkliste, Lese- und Watchliste, Sammlung</summary>

Ein Board im Browser:

![Ein Board mit den Spalten Offen, In Arbeit und Erledigt](docs/screenshots/de/board-wide-light.png)

Eine Routine, eine Packliste und eine Checkliste am Handy. Abgehakte Punkte einer Routine oder Checkliste bleiben an ihrem Platz, bis die Liste zurückgesetzt wird:

<p align="center">
  <img src="docs/screenshots/de/routine-narrow-dark.png" width="30%" alt="Eine Morgenroutine, zwei von fünf Schritten erledigt">
  <img src="docs/screenshots/de/packing-narrow-dark.png" width="30%" alt="Eine Packliste, nach Kategorien sortiert">
  <img src="docs/screenshots/de/checklist-narrow-dark.png" width="30%" alt="Eine Checkliste mit zwei abgehakten Punkten">
</p>

Eine Lese- und Watchliste, nach Art sortiert:

![Eine Liste mit Büchern, Filmen und einem Podcast](docs/screenshots/de/media-wide-light.png)

Eine Sammlung. Du kannst mehrere Fotos auf einmal hinzufügen:

![Eine Sammlung von Ausflugszielen als Fotokacheln](docs/screenshots/de/collection-wide-light.png)

</details>

## Datenschutz

- Keine Werbung, kein Tracking, keine Analyse. Ohne Konto bleiben die Daten auf dem Gerät, mit Konto gehen sie nur an deinen eigenen Server.
- Fremde Dienste werden nur genutzt, wenn du sie einschaltest: ntfy, der Push-Dienst deines Browsers (Web Push), Webhooks.
- Der Server speichert deine Listen unverschlüsselt: Wer ihn betreibt, kann sie lesen. Auch Backup-Dateien sind nicht verschlüsselt.

## Schnellstart

Braucht Docker Engine mit dem Compose-Plugin. Lege einen leeren Ordner mit dieser `docker-compose.yml` an:

```yaml
services:
  listhaven:
    image: ghcr.io/jamdevlab/listhaven:latest  # oder eine feste Version
    restart: unless-stopped
    ports:
      - "127.0.0.1:8080:8000"                  # nur dieser Rechner; andere Geräte über HTTPS
    volumes:
      - listhaven-data:/data                   # Datenbank, Fotos und Backups
    environment:
      TZ: Europe/Berlin                        # deine Zeitzone, für CalDAV
      # LISTHAVEN_PUBLIC_URL: https://listen.example.org  # Adresse, die deine Geräte benutzen
    # Absicherung: nur /data und /tmp sind beschreibbar, keine Linux-Capabilities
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

Starten:

```bash
docker compose up -d
docker compose logs listhaven   # zeigt den einmaligen Einrichtungscode
```

http://localhost:8080 öffnen und unter Optionen → Konto & Sync mit dem Einrichtungscode das erste Konto anlegen. **Andere Geräte brauchen HTTPS**, zum Beispiel über Tailscale oder das mitgelieferte Caddy: siehe [Den Server betreiben](docs/server.de.md).

**Web-App auf Handy oder PC:** Die `https://`-Adresse deines Servers im Browser öffnen und „App installieren“ wählen (auf iOS: Teilen → Zum Home-Bildschirm). Mit Chrome oder Edge installiert, steht sie auch im Teilen-Menü. Nötig ist eine eigene Domain mit Zertifikat oder eine Tailscale-Adresse (`https://….ts.net`). Über `http://` mit einer IP-Adresse erlauben Browser weder die Installation noch Offline-Nutzung oder Benachrichtigungen.

**Android** (ab Version 8)**:** Die APK von der [Releases-Seite](https://github.com/JamDevLab/ListHaven/releases/latest) installieren und unter Optionen → Konto & Sync die Adresse deines Servers (`https://…`) eintragen.

## Konfiguration

Unter `environment` in der `docker-compose.yml` setzen. Die [docker-compose.yml aus diesem Repository](docker-compose.yml) enthält schon alle, liest die Werte aus einer `.env`-Datei daneben (Vorlage: [.env.example](.env.example)) und bringt Caddy für HTTPS mit.

| Variable | Standard | Bedeutung |
|---|---|---|
| `LISTHAVEN_PUBLIC_URL` | leer | Adresse, die deine Geräte nutzen; Links und Knöpfe in ntfy- und Webhook-Erinnerungen |
| `LISTHAVEN_REQUIRE_LOGIN` | `1` | Die Web-App zeigt nur die Anmeldung, bis sich jemand anmeldet. `0`: Sie lässt sich auch ohne Konto benutzen |
| `LISTHAVEN_BACKUP_KEEP` | `30` | So viele automatische Backups bleiben; `0` schaltet sie aus |
| `LISTHAVEN_BACKUP_HOURS` | `24` | Stunden zwischen zwei automatischen Backups |
| `LISTHAVEN_BACKUP_DIR` | `/data/backups` | Ordner für die automatischen Backups |
| `LISTHAVEN_PHOTO_QUOTA_MB` | `500` | Platz für Fotos je Konto in MB; `0` erlaubt keine |
| `LISTHAVEN_OPEN_REGISTRATION` | `0` | `1`: Listen-Links dürfen eine begrenzte Zahl Konten anlegen |
| `LISTHAVEN_OIDC_ISSUER`, `LISTHAVEN_OIDC_CLIENT_ID`, `LISTHAVEN_OIDC_CLIENT_SECRET` | leer | Anmeldung über deinen eigenen OpenID-Connect-Anbieter ([Einrichtung](docs/server.de.md#konten)); braucht auch `LISTHAVEN_PUBLIC_URL` |
| `LISTHAVEN_OIDC_NAME` | `OpenID Connect` | Name des Anbieters auf dem Knopf |
| `LISTHAVEN_OIDC_AUTO_CREATE` | `0` | `1`: Wer sich beim Anbieter anmelden kann, bekommt ein Konto |
| `LISTHAVEN_PROXY_IPS` | dieser Rechner und Docker-Netze | Adresse eines Reverse Proxys, der woanders läuft (ohne die Compose-Datei dieses Repositorys: `FORWARDED_ALLOW_IPS`) |
| `LISTHAVEN_VAPID_SUBJECT` | Platzhalter | Kontakt für Push-Dienste (`mailto:` oder `https:`) |
| `LISTHAVEN_DOMAIN` | `localhost` | Domain für das mitgelieferte Caddy (`--profile caddy`) |
| `TZ` | `Europe/Berlin` | Deine Zeitzone, für CalDAV |

## Dokumentation

- [Den Server betreiben](docs/server.de.md): HTTPS, Backup und Zurückspielen, Erinnerungen, Passwort vergessen, Updates
- [REST-API, Add-ons und CalDAV](docs/integrations.de.md)
- [Android-App bauen](docs/android-build.md) (englisch)
- [Glossar](GLOSSARY.md) und [Entscheidungen](docs/adr) (englisch)

**Bekannte Grenzen:** Aufgaben mit Wiederholung lassen sich nur in der App abhaken, nicht über die API. Eine monatliche Wiederholung am 31. bleibt nach dem Februar auf dem 28. Wer dieselbe Google-Tasks- oder CSV-Datei zweimal importiert, hat die Listen doppelt.

## Entwicklung

Benötigt Node.js 22 oder neuer und Python 3.12 oder neuer.

```bash
cd backend
python3 -m venv .venv
.venv/bin/pip install -r requirements.txt -e '.[dev]' -e ../addons/listhaven-webhook
.venv/bin/pytest
.venv/bin/uvicorn --factory listhaven.app:create_app   # API auf Port 8000
```

```bash
cd frontend
npm install
npm run dev        # http://localhost:5173, nutzt die API auf Port 8000
npm run check      # Typprüfung
npm test           # Unit-Tests
npm run test:e2e   # End-to-End-Tests in Google Chrome, brauchen das .venv des Backends
```

- **Screenshots:** `cd frontend && node ../tools/make-screenshots.mjs`, danach `node tools/make-social.mjs` für das Vorschaubild.
- **Release:** dieselbe Version in `backend/pyproject.toml`, `frontend/package.json` und `android/app/build.gradle` setzen (prüfen mit `sh tools/check-version.sh`), den Abschnitt in beiden Changelogs datieren, Tag `vX.Y.Z` pushen.

## Mitwirken

Issues und Pull Requests sind willkommen, siehe [CONTRIBUTING.md](CONTRIBUTING.md). Sicherheitslücken bitte privat melden, wie in [SECURITY.md](SECURITY.md) beschrieben.

## KI-Unterstützung

Dieses Projekt wurde mit Hilfe von KI-Werkzeugen (Claude von Anthropic) entwickelt. Anforderungen, Designentscheidungen sowie Prüfung und Test der Ergebnisse liegen beim Maintainer. Der Code ist durch automatische Tests abgedeckt (`pytest`, `npm test`, `npm run test:e2e`), aber nicht unabhängig geprüft. Prüfe ihn selbst oder lass ihn prüfen, bevor du ihm sensible Daten anvertraust. Fehler bitte als Issue, Sicherheitslücken privat melden (siehe [SECURITY.md](SECURITY.md)).

## Lizenz

ListHaven steht unter der [GNU Affero General Public License v3.0 oder später](LICENSE) (AGPL-3.0-or-later) und kommt ohne Gewährleistung (Abschnitte 15 und 16). Copyright (C) 2026 JamDevLab. Fremde Komponenten: [THIRD-PARTY-NOTICES.md](THIRD-PARTY-NOTICES.md).

Google Tasks, Todoist, Thunderbird, Tailscale und andere Produktnamen sind Marken ihrer Inhaber. ListHaven steht in keiner Verbindung zu ihnen und wird nicht von ihnen unterstützt.
