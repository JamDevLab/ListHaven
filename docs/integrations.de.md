# REST-API, Add-ons und CalDAV

[English](integrations.md) · **Deutsch**

## API und Add-ons

- **API-Tokens:** Unter Optionen → Andere Programme → API-Tokens erstellst du ein Token (wird einmal angezeigt, auf Wunsch nur lesend). Benutze es als `Authorization: Bearer lh_…`.
- **REST-API:** `GET /api/v1/lists`, `GET|POST /api/v1/lists/{id}/tasks`, `PATCH|DELETE /api/v1/tasks/{id}`. Die OpenAPI-Beschreibung liegt unter `/api/openapi.json`. Änderungen darüber erscheinen live in den Apps.
- **Aufgaben mit Wiederholung** lassen sich nur in der App abhaken, denn sie rechnet den nächsten Termin aus. Die REST-API antwortet bei `done` auf so einer Aufgabe mit `409`.
- **Add-ons** sind Python-Pakete auf dem Server, die einen Entry Point in der Gruppe `listhaven.addons` anmelden. Das Docker-Image enthält das Beispiel-Add-on **Webhook** ([addons/listhaven-webhook](../addons/listhaven-webhook)): Trage unter Optionen → Andere Programme → Add-ons eine `https://`-Adresse ein, dann werden die Änderungen deiner Listen als JSON dorthin gesendet (z. B. n8n, Node-RED).
- **Add-on installieren:** `pip install <Paket>` in der Python-Umgebung des Servers (in Docker: ins Dockerfile) und neu starten. Geladene Add-ons stehen im Serverlog und unter `GET /api/v1/addons`; ein Add-on, das nicht lädt, wird übersprungen.
- **Add-on schreiben:** siehe die [englische Seite](integrations.md#api-and-add-ons) (Entry Point `listhaven.addons`, Funktion `setup(ctx)` mit `ctx.on_change(...)` und `ctx.write(...)`). Add-ons haben vollen Zugriff auf die Daten des Servers: installiere nur Code, dem du vertraust.

## CalDAV

Tasks.org (über DAVx5 auf Android) und Thunderbird können deine Listen als Aufgabenlisten lesen und schreiben.

- **Adresse:** `https://<deine Domain>/dav/` (die Basis-URL `https://<deine Domain>/` geht auch). **Benutzer:** dein Handle. **Passwort:** ein API-Token (Optionen → Andere Programme → API-Tokens; ein Nur-Lesen-Token ergibt schreibgeschützte Listen).
- **Was synchronisiert wird:** Jede Liste, in der du Mitglied bist, ist ein Kalender (Aufgabenliste) mit dem Namen aus deiner Seitenleiste. Titel, Notiz, Fälligkeit mit Uhrzeit, Erledigt, Unteraufgaben, Wiederholung und in Einkaufslisten Menge und Kategorie. Nur in ListHaven vorhandene Daten (Icons, Einheiten außerhalb des Titeltexts, Sterne, Erinnerungen) bleiben unberührt. Eigenschaften, die andere Apps hinzufügen, werden nicht gespeichert.
- **Einkaufslisten** erscheinen als normale Aufgabenlisten: Die Menge steht vor dem Titel („1½ kg Mehl“) und wird beim Ändern des Texts dort wieder ausgelesen.
- Betrachter und Nur-Lesen-Tokens sehen die Listen schreibgeschützt. Ändern beide Seiten gleichzeitig, gewinnt pro Feld die letzte Änderung.
- **Reverse Proxy:** Er muss die WebDAV-Methoden `PROPFIND` und `REPORT` (sowie `PUT`, `DELETE`) unverändert durchreichen. Caddy tut das; manche Proxys und CDNs blockieren sie.
- Zeiten mit UTC-Kennzeichen werden mit der Zeitzone des Servers umgerechnet (`TZ` des Containers setzen, falls nicht UTC).
