// Entry point. Checks for a secure context before anything else loads: over plain http (e.g. http://<IP>:8080)
// browsers turn off what the app needs (crypto.randomUUID, the service worker, the login cookie), so it
// would stay blank. Only HTTPS and localhost count as secure.
const host = window.ListHavenHost
if (host) {
  // Android's share window, background sync and widgets: the same app files without the app around them.
  if (location.search === '?page=share') void import('./native/share').then((m) => m.openShareWindow(host))
  else if (location.search === '?page=widget') void import('./native/widgetPage').then((m) => m.refreshWidgets(host))
  else void import('./native/background').then((m) => m.runInBackground(host))
} else if (window.isSecureContext) {
  void import('./start').then((m) => m.start())
} else {
  const de = navigator.language.toLowerCase().startsWith('de')
  const [title, text] = de
    ? ['Bitte über HTTPS öffnen', 'ListHaven läuft nur über eine sichere Adresse (https://…), zum Beispiel die Domain oder Tailscale-Adresse deines Servers. Über eine IP-Adresse mit http:// schaltet der Browser die Anmeldung und den Offline-Modus ab.']
    : ['Please open over HTTPS', 'ListHaven only runs on a secure address (https://…), for example your server\'s domain or Tailscale address. Over an IP address with http:// the browser turns off sign-in and offline use.']
  const box = document.createElement('main')
  box.style.cssText = 'max-width:32rem;margin:15vh auto;padding:0 16px;font-family:system-ui,sans-serif;line-height:1.5'
  box.append(Object.assign(document.createElement('h1'), { textContent: title }), Object.assign(document.createElement('p'), { textContent: text }))
  document.getElementById('app')!.replaceWith(box)
}
