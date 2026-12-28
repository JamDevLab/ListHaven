# Native Android parts load the web app instead of reading its data

The data lives in the WebView's IndexedDB, which native code cannot read. The share window and the background sync therefore open the web app's own files in a second WebView with the same origin. They use the same stores, outbox and merge code as the app, and Java only starts them and hands over the result, such as reminders to plan. The cost is that every background sync starts a WebView, which takes more memory and battery than a plain HTTP request.

Widgets are drawn by Android from a copy of the lists that the web app leaves behind. A tick in a widget waits in a queue until a page of the web app has put it into the database, so the rules for ticking exist only once. After a sync or a change in the open app the copy is written again; until then a widget can show an older state.

**Considered options:** moving the app's storage to native SQLite: a migration of every installed app and a second storage layer next to the browser's. A native inbox and snapshot that the web app fills and empties: no sync while the app is closed, so a reminder from another device would not ring.
