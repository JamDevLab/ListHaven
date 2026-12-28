// A new app version. Web: the service worker has it ready, and the page switches (a reload) in a quiet moment. Until then it says so and offers to do it now.
// Android app: its files are inside the APK, so it only says when the server runs a newer or an older version.
import { registerSW } from 'virtual:pwa-register'
import { apiFetch } from './app.svelte'
import { isApp } from './server'
import { undoState } from './undo.svelte'

export const REPO_URL = 'https://github.com/JamDevLab/ListHaven'
/** Where new APKs are published. */
export const RELEASES_URL = `${REPO_URL}/releases/latest`

const CHECK_MS = 60 * 60 * 1000 // an installed app can stay open for days

const IDLE_MS = 60_000 // a page on the screen counts as unused after this
const LOOK_MS = 1_000
const TOLD_MS = 5_000
const RELOADED_KEY = 'listhaven.updated'

/** `ask`: a version waits for a quiet moment or a click. `done`: it just did. `outdated`: which side is behind (Android app only). */
export const appUpdate = $state<{ ask: boolean; done: boolean; outdated: 'app' | 'server' | null }>({ ask: false, done: false, outdated: null })

/** Which side needs an update. Compares major and minor only: a patch release fits the other side as it is. */
export function outdatedSide(server: string, app: string): 'app' | 'server' | null {
  const [a, b] = [server, app].map((v) => v.split('.').map(Number))
  const newer = a[0] - b[0] || a[1] - b[1]
  return newer > 0 ? 'app' : newer < 0 ? 'server' : null
}

/** "Later" holds until the app starts again; the check runs each time the app comes to the front. */
let dismissed = false

async function checkServerVersion() {
  try {
    const { version } = (await (await apiFetch('/api/v1/health')).json()) as { version?: string }
    if (version && !dismissed) appUpdate.outdated = outdatedSide(version, __APP_VERSION__)
  } catch {
    // offline or no server yet
  }
}

let apply: (reload?: boolean) => Promise<void> = async () => {}
/** Another tab switched already: this page only has to reload. */
let tookOver = false
/** This page asked for the switch, so it reloads as soon as the new version runs. */
let switching = false
let lastInput = -Infinity

/** A reload would lose something: an open window, typed text, a selection, or the offer to undo. */
const busy = (): boolean =>
  !!undoState.current ||
  !!document.querySelector('dialog[open], [data-busy]') ||
  [...document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('input:not([type=checkbox], [type=radio]), textarea')].some((el) => el.value !== el.defaultValue)

const quiet = (): boolean => (document.visibilityState === 'hidden' || performance.now() - lastInput > IDLE_MS) && !busy()

function reload(): void {
  try {
    sessionStorage.setItem(RELOADED_KEY, String(Date.now()))
  } catch {
    // Storage blocked: only the message after the reload is missing.
  }
  location.reload()
}

/** Says so after a reload for a new version. Returns whether there was one just now. */
function tellUpdated(): boolean {
  try {
    const at = Number(sessionStorage.getItem(RELOADED_KEY))
    sessionStorage.removeItem(RELOADED_KEY)
    if (Date.now() - at > IDLE_MS) return false
  } catch {
    return false
  }
  appUpdate.done = true
  setTimeout(() => (appUpdate.done = false), TOLD_MS)
  return true
}

let waiting = false
function switchWhenQuiet(justReloaded: boolean): void {
  if (waiting) return
  waiting = true
  // Ready again right after a reload: something is wrong or a second update came; asking cannot loop.
  if (justReloaded) return void (appUpdate.ask = true)
  let asked = false
  const look = () => {
    if (switching) return
    if (quiet()) return void loadNewVersion()
    // Behind an open window its buttons would not work.
    if (!asked && !document.querySelector('dialog[open]')) asked = appUpdate.ask = true
  }
  look()
  setInterval(look, LOOK_MS)
  document.addEventListener('visibilitychange', look)
}

/** Registers the service worker; called once at start. */
export function watchForUpdates(): void {
  if (isApp()) {
    void checkServerVersion()
    document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void checkServerVersion())
    return
  }
  if (!('serviceWorker' in navigator)) return
  const justReloaded = tellUpdated()
  for (const type of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchmove']) addEventListener(type, () => (lastInput = performance.now()), { passive: true, capture: true })
  apply = registerSW({
    onNeedRefresh: () => switchWhenQuiet(justReloaded),
    onNeedReload: () => (switching ? reload() : (tookOver = true)),
    onRegisteredSW(_url, registration) {
      if (!registration) return
      const check = () => navigator.onLine && registration.update().catch(() => {})
      setInterval(check, CHECK_MS)
      // Coming back to the app (e.g. the phone unlocked) is a good moment to look.
      document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && check())
    },
  })
}

/** Switches to the new version: the waiting service worker takes over and the page reloads. Data stays in IndexedDB. */
export function loadNewVersion(): void {
  switching = true
  if (tookOver) reload()
  else void apply(true)
}
export function dismissNewVersion(): void {
  if (appUpdate.outdated) dismissed = true
  appUpdate.ask = false
  appUpdate.outdated = null
}
