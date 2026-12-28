# Contributing / Mitwirken

**English** · [Deutsch](#deutsch)

## English

Thanks for helping out! For larger changes, please open an issue first so we can agree on the idea.

### Development

- Requirements and build commands: see [Development](README.md#development).
- Keep it small: please don't add libraries unless there is a strong reason.
- Run `cd backend && .venv/bin/pytest` and `cd frontend && npm run check && npm test` before opening a pull request. Core logic gets a unit test.
- UI strings: `frontend/src/i18n/en.json`, `de.json` (English and German).
- New language: copy `en.json` to `frontend/src/i18n/<code>.json` and translate it; missing texts appear in English. Names of list types and categories are in `frontend/src/listtypes/builtin.ts`: add them to your file with the English text as the key (`"Shopping list": "Liste de courses"`). For icons and categories of groceries, add the words of your language in `frontend/src/icons/words/<code>.json`.
- If your change affects the look, update the screenshots (see the README, section Development).
- Add changes to `CHANGELOG.md` (English) and `CHANGELOG.de.md` (German).

### License of contributions

Contributions are accepted under the license of the project, [AGPL-3.0-or-later](LICENSE) (inbound = outbound), without further terms and without a CLA. You wrote it yourself or have the right to submit it. If you used AI tools, you reviewed the result and say so in the pull request.

## Deutsch

Danke, dass du mithelfen möchtest! Bitte öffne bei größeren Änderungen zuerst ein Issue, damit wir die Idee abstimmen können.

### Entwicklung

- Voraussetzungen und Build-Befehle: siehe [Entwicklung](README.de.md#entwicklung).
- Klein halten: bitte keine Bibliotheken hinzufügen, außer es gibt einen guten Grund.
- Vor dem Pull Request `cd backend && .venv/bin/pytest` und `cd frontend && npm run check && npm test` ausführen. Kernlogik bekommt einen Unit-Test.
- Oberflächentexte: `frontend/src/i18n/en.json`, `de.json` (Englisch und Deutsch).
- Neue Sprache: `en.json` nach `frontend/src/i18n/<Kürzel>.json` kopieren und übersetzen; fehlende Texte erscheinen auf Englisch. Die Namen der Listentypen und Kategorien stehen in `frontend/src/listtypes/builtin.ts`: Trage sie in deiner Datei mit dem englischen Text als Schlüssel ein (`"Shopping list": "Liste de courses"`). Für Symbole und Kategorien von Lebensmitteln kommen die Wörter deiner Sprache in `frontend/src/icons/words/<Kürzel>.json`.
- Wenn sich das Aussehen ändert, die Screenshots neu erzeugen (siehe README, Abschnitt Entwicklung).
- Änderungen in `CHANGELOG.md` (Englisch) und `CHANGELOG.de.md` (Deutsch) eintragen.

### Lizenz der Beiträge

Beiträge werden unter der Lizenz des Projekts angenommen, [AGPL-3.0-or-later](LICENSE) (inbound = outbound), ohne weitere Bedingungen und ohne CLA. Du hast den Beitrag selbst geschrieben oder hast das Recht, ihn einzureichen. Wenn du KI-Werkzeuge genutzt hast, hast du das Ergebnis geprüft und kennzeichnest das im Pull Request.
