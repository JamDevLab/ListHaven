# REST API, add-ons and CalDAV

**English** · [Deutsch](integrations.de.md)

## API and add-ons

- **API tokens:** Options → Other programs → API tokens creates a token (shown once, optionally read only). Use it as `Authorization: Bearer lh_…`.
- **REST API:** `GET /api/v1/lists`, `GET|POST /api/v1/lists/{id}/tasks`, `PATCH|DELETE /api/v1/tasks/{id}`. The OpenAPI description is at `/api/openapi.json`. Changes made through it reach the apps live.
- **Repeating tasks** can only be ticked in the app: it works out the next date. The REST API answers `409` to `done` on such a task.
- **Add-ons** are Python packages on the server that register an entry point in the group `listhaven.addons`. The Docker image contains the example add-on **Webhook** ([addons/listhaven-webhook](../addons/listhaven-webhook)): set a `https://` address under Options → Other programs → Add-ons and the changes of your lists are POSTed there as JSON (e.g. n8n, Node-RED).
- **Install an add-on:** `pip install <package>` in the server's Python environment (in Docker: add it to the Dockerfile) and restart. Loaded add-ons are listed at `GET /api/v1/addons` and in the server log; one that fails to load is skipped.
- **Write an add-on:** a package whose `pyproject.toml` has

  ```toml
  [project.entry-points."listhaven.addons"]
  myaddon = "my_package:setup"
  ```

  and a function `setup(ctx)`:

  ```python
  def setup(ctx):
      def on_change(changes):  # runs on a worker thread after each commit; errors are logged, never break requests
          for c in changes:    # entity, id, field, value, hlc, origin, listId, scopeUserId, userId (writer)
              ...
      ctx.on_change(on_change)
      # ctx.write(user_id, [{"entity": "tasks", "id": "...", "field": "title", "value": "..."}])
      # writes as that user (their roles apply) with the add-on's name as origin; ctx.connect() opens the database
  ```

  Add-ons run with full access to the server's data: install only code you trust.

## CalDAV

Tasks.org (via DAVx5 on Android) and Thunderbird can read and write your lists as task lists.

- **Address:** `https://<your domain>/dav/` (the base URL `https://<your domain>/` works too). **User:** your handle. **Password:** an API token (Options → Other programs → API tokens; a read-only token gives read-only lists).
- **What is synced:** every list you are a member of is one calendar (task list), named like in your sidebar. Title, note, due date and time, done, subtasks, repeat rule and, in shopping lists, quantity and category. ListHaven-only data (icons, units beyond the title text, stars, reminders) stays untouched. Properties other apps add are not kept.
- **Shopping lists** appear as plain task lists: the quantity is written in front of the title ("1½ kg Flour") and read back when you change the text there.
- Viewers and read-only tokens see the lists as read-only. A change on both sides at once: the last writer per field wins.
- **Reverse proxy:** it must pass the WebDAV methods `PROPFIND` and `REPORT` (and `PUT`, `DELETE`) unchanged. Caddy does; some proxies and CDNs block them.
- Times with a UTC marker are converted with the server's time zone (set `TZ` for the container if it is not UTC).
