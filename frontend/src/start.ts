// The app's real start; main.ts loads it only in a secure context.
import { mount } from 'svelte'
import '@fontsource-variable/roboto'
import '@fontsource-variable/fredoka'
import './app.css'
import App from './App.svelte'
import { language, t } from './i18n/i18n'
import { account } from './account/account.svelte'
import { autoDeleteDone, db, photos, route, seed, tasks } from './app/app.svelte'
import { confirmDialog } from './app/ask.svelte'
import { watchForUpdates } from './app/update.svelte'
import { isApp } from './app/server'
import { followKeyboard } from './app/keyboard'
import './app/install.svelte' // listens for the browser's install offer from the start

document.documentElement.lang = language

export async function start() {
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('demo')) {
    await (await import('./app/demo')).fillDemo()
  }
  // With a stored account the engine starts first (local only), so auto-delete is recorded; the start lists come from the server.
  if (!(await account.resume())) await seed()
  await autoDeleteDone()
  await tasks.remindDue()
  void photos.tidy()
  followKeyboard()
  document.addEventListener('touchstart', () => {}, { passive: true }) // Safari on the iPhone shows :active only with a listener
  if (isApp()) document.documentElement.dataset.app = '' // for app.css
  mount(App, { target: document.getElementById('app')! })
  watchForUpdates()
  if (isApp()) {
    (await import('./app/androidBack')).handleBackButton()
    // Never blocks or breaks the start: the notifications only add to the app.
    void import('./app/notifications').then((m) => m.startNotifications()).catch((e) => console.warn('notifications:', e))
    void import('./native/widgetApp').then((m) => m.startWidgets()).catch((e) => console.warn('widgets:', e))
    let told = false // once per app start is enough
    void import('./backup/device').then((m) =>
      m.startDailyBackup(db, async (e) => {
        console.warn('backup:', e)
        if (told) return
        told = true
        const open = await confirmDialog({ title: t('backup.autoFailedTitle'), message: t('backup.autoFailedText'), confirmLabel: t('backup.autoFailedOpen') })
        if (open) route.openSettings('data')
      }),
    )
  }
  // Browsers may delete the data of a site when the disk fills up; without an account it is the only copy.
  // Not before there is a task: Firefox asks the user.
  else if ((await db.tasks.count()) > 0) void navigator.storage?.persist?.().catch(() => {})
  void account.startUp() // network: never blocks the start, the app works offline
}

