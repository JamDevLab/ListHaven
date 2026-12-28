# One PWA and one APK instead of three app variants

The original plan had three installable apps (all lists, tasks only, shop only) as separate PWAs on overlapping scopes and three APK flavors. We ship one PWA and one APK. Three APKs would store and sync the same lists three times, overlapping PWA scopes may not install side by side, and the real wish (open a list directly) does not justify that cost. Per-list home screen shortcuts are also left out for now.
