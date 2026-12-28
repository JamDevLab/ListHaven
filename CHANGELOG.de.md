# Changelog

[English](CHANGELOG.md) · **Deutsch**

Alle wichtigen Änderungen stehen hier. Das Format folgt [Keep a Changelog](https://keepachangelog.com/de/1.1.0/), die Versionsnummern folgen [Semantic Versioning](https://semver.org/lang/de/).

## [Unreleased]

## [0.8.1] - 2026-12-28

### Behoben

- Der Text in Dropdowns sitzt mittig.

### Geändert

- In einer Sammlung steht das Foto vorn: groß in den Details eines Eintrags und beim Hinzufügen direkt unter dem Titel. Ein Eintrag mit Foto braucht keinen Titel mehr.
- Die Android-App braucht jetzt mindestens Android 8 (vorher Android 7), weil Capacitor 9 Android 7 nicht mehr unterstützt.

## [0.8.0] - 2026-12-28

### Neu

- Anmeldung über deinen eigenen OpenID-Connect-Anbieter (Authentik, Authelia, Keycloak und andere), im Browser und in der Android-App. Jeder verknüpft sein eigenes Konto; neue Personen kommen mit einer Einladung dazu, oder automatisch, wenn der Server das erlaubt. Passwörter funktionieren weiterhin.
- Neuer Listentyp „Sammlung“: Einträge erscheinen als Kacheln mit ihrem Foto. Du kannst mehrere Fotos auf einmal hinzufügen und die Kacheln durch Ziehen sortieren.
- Mehrere Einträge auf einmal einfügen, einer pro Zeile: beim Anlegen einer Liste, über das Menü einer Liste oder direkt im Feld zum Hinzufügen. Eine Vorschau zeigt, was erkannt wurde, und du kannst Zeilen weglassen. Aufzählungszeichen und Nummerierung werden entfernt, Links kommen ins Feld „Link“, und „Rückgängig“ nimmt alle zusammen zurück.
- Ein Menü an jeder Aufgabe, wenn du mit der Maus arbeitest (drei Punkte neben dem Stern): an den Anfang verschieben, Datum setzen, Unteraufgabe hinzufügen, ein- oder ausrücken, löschen oder in eine andere Liste verschieben. Solange es offen ist, löscht die Entf-Taste die Aufgabe.
- Mit der Maus eine Aufgabe ein Stück nach rechts ziehen macht sie zur Unteraufgabe der Aufgabe darüber, nach links hebt es wieder auf.
- CSV-Dateien lassen sich auch beim Einfügen von Einträgen einlesen, für eine neue Liste oder in eine bestehende. Notiz, Datum, Link, Tags, Unteraufgaben und die Art (Film, Serie) bleiben erhalten.
- CSV-Import in den Optionen: Du wählst, welchen Listentyp die neuen Listen bekommen. Eine Spalte mit Links wird jetzt auch gelesen.
- Listen mit Gruppen können alles in einer Reihenfolge zeigen, zum Beispiel eine Filmreihe aus Filmen und Serien. Umschalten kannst du im Menü der Liste; Film oder Serie steht dann als Tag am Eintrag.
- Lese-/Watchlisten zeigen deine eigene Bewertung am Ende der Zeile, zum Beispiel 4/5.
- Unteraufgaben haben in der Liste einen Stern und einen Link-Knopf wie Aufgaben.

### Behoben

- Text, den man im Fenster zum Hinzufügen direkt nach Enter tippte, ging manchmal verloren.
- Nach dem Einrücken ließ sich eine Aufgabe manchmal erst nach dem Neuladen der Seite wieder öffnen.
- Wer direkt nach dem Setzen eines Datums das Menü einer Aufgabe öffnete, sah manchmal noch einmal das Datumsfenster.
- Android-App: Sie konnte sich direkt nach dem Öffnen schließen, wenn Android ihre Seite im Hintergrund beendet hatte, um Speicher freizugeben. Jetzt lädt sie die Seite neu.
- Android-App: Lange Listen und die Optionen zeigen einen Scrollbalken.

### Geändert

- Der Scrollbalken am Computer ist schmal und passt sich dem hellen oder dunklen Design an.
- Das Docker-Image nutzt Python 3.15 und Node 26. Viele weitere Abhängigkeiten wurden aktualisiert.

## [0.7.0] - 2026-12-28

Erste veröffentlichte Version. Die Versionen 0.1 bis 0.6 waren Entwicklungsschritte und wurden nie veröffentlicht.

### Neu

- Listen und Aufgaben, die ohne Netz funktionieren: im Browser, als installierte Web-App und als Android-App. Ein Konto auf dem eigenen Server ist freiwillig.
- Listentypen: Aufgaben, Einkauf, Checkliste, Routine, Packliste, Lese-/Watchliste und ein Board mit bis zu sechs Spalten.
- Aufgaben mit Unteraufgaben, Notizen, Link, Foto, Stern, farbigen Tags, Fälligkeit mit Uhrzeit und Wiederholung. Ein Datum im Titel wird beim Tippen erkannt.
- Einkaufslisten, die die Menge aus dem Text lesen, Symbol und Kategorie wählen, sich frühere Einkäufe merken und der Reihenfolge deines Ladens folgen.
- „Heute“, Suche und Kalender (Monat und Woche) über alle Listen.
- Geteilte Listen mit Einladungslinks, Bearbeitern und Betrachtern. Aufgaben lassen sich einer Person zuweisen, und Mitglieder erfahren, was andere hinzugefügt haben.
- Erinnerungen über die Android-App, Web Push, ntfy oder einen Webhook.
- Android: Widgets, Teilen-Menü, Abgleich bei geschlossener App, fällige Aufgaben im Handykalender, automatisches Backup in einen Ordner.
- Server mit Konten, mehreren Admins und automatischen Backups. Gelöschtes entfernt er nach 90 Tagen endgültig. Das Docker-Image gibt es für amd64 und arm64.
- Backup als eine Datei, Import aus Google Tasks, Todoist und CSV.
- REST-API mit Tokens, CalDAV für Tasks.org und Thunderbird, Server-Add-ons in Python.
- Deutsch und Englisch, hell und dunkel, Tastenkürzel.
