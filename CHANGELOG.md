# Changelog

**English** · [Deutsch](CHANGELOG.de.md)

All notable changes are documented here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [0.8.1] - 2026-12-28

### Fixed

- The text in dropdowns is centered.

### Changed

- In a collection the photo comes first: large in the details of an entry, and right below the title when you add one. An entry with a photo no longer needs a title.
- The Android app needs Android 8 or newer (before: Android 7), because Capacitor 9 no longer supports Android 7.

## [0.8.0] - 2026-12-28

### Added

- Sign in through your own OpenID Connect provider (Authentik, Authelia, Keycloak and others), in the browser and in the Android app. Everyone links their own account; new people come in with an invite, or automatically if the server allows it. Passwords keep working.
- New list type "Collection": entries are shown as tiles with their photo. You can add several photos at once and sort the tiles by dragging.
- Paste several entries at once, one per line: when creating a list, from the menu of a list, or straight into the add field. A preview shows what was recognized and lets you leave lines out. Bullets and numbering are removed, links go into the "Link" field, and "Undo" takes all of them back.
- A menu on every task when you use a mouse (three dots beside the star): move to the top, set the date, add a subtask, indent or outdent, delete, or move to another list. While it is open, the Delete key deletes the task.
- With the mouse, pull a task a little to the right to make it a subtask of the task above, and to the left to undo that.
- CSV files can be read when pasting entries too, for a new list or into an existing one. Note, date, link, tags, subtasks and the kind (film, series) are kept.
- CSV import in the options: choose which list type the new lists get. A column with links is read as well.
- Lists with groups can show everything in one order, for example a film series that mixes films and series. Switch it in the menu of the list; film or series is then a tag on the entry.
- Reading / watch lists show your own rating at the end of the row, for example 4/5.
- Subtasks have a star and a link button in the list, like tasks.

### Fixed

- Text typed right after Enter in the add window was sometimes lost.
- After indenting a task it sometimes could not be opened until the page was reloaded.
- Opening the menu of a task right after setting a date could show the date window again.
- Android app: it could close right after opening when Android had ended its page in the background to free memory. It now loads the page again.
- Android app: long lists and options show a scrollbar.

### Changed

- The scrollbar on a computer is narrow and follows the light or dark theme.
- The Docker image uses Python 3.15 and Node 26. Many other dependencies were updated.

## [0.7.0] - 2026-12-28

First public release. Versions 0.1 to 0.6 were development steps and were never published.

### Added

- Lists and tasks that work without a network, in the browser, as an installed web app and as an Android app. An account on your own server is optional.
- List types: todo, shopping, checklist, routine, packing list, reading/watch list and a board with up to six columns.
- Tasks with subtasks, notes, a link, a photo, a star, coloured tags, due date and time, and repeats. A date in the title is recognized while you type.
- Shopping lists that read the quantity from the text, choose icon and category, remember what you bought and follow the order of your store.
- Today, search and a calendar (month and week) over all lists.
- Shared lists with invite links, editors and viewers. Tasks can be assigned to one person, and members hear what others added.
- Reminders through the Android app, Web Push, ntfy or a webhook.
- Android: widgets, share menu, sync while the app is closed, due tasks in the phone's calendar, automatic backup into a folder.
- Server with accounts, several admins, automatic backups, and removal of deleted data after 90 days. The Docker image is for amd64 and arm64.
- Backup as one file, and import from Google Tasks, Todoist and CSV.
- REST API with tokens, CalDAV for Tasks.org and Thunderbird, server add-ons in Python.
- English and German, light and dark, keyboard shortcuts.
