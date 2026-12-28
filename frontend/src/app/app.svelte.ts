// Everything the components share: the database, the stores, the list types and the current route.
import { LOCAL_USER, ListHavenDB, type List } from '../db/db'
import { language, t } from '../i18n/i18n'
import { formatQuantity } from '../listtypes/quantity'
import { canEdit, createListStore } from '../lists/listStore'
import { builtinListTypes, shopping, todo } from '../listtypes/builtin'
import { withOwn } from '../listtypes/categories'
import type { FieldDef, ListType, Text } from '../listtypes/listTypes'
import { sharedToWeb, taskFromShare } from '../native/shared'
import type { Photo } from '../photos/photo'
import { createPhotoStore } from '../photos/photoStore'
import { photoCacheBytes } from '../settings/settings'
import { settings } from '../settings/settings.svelte'
import { createSuggestionStore } from '../tasks/suggestionStore'
import type { Task } from '../tasks/task'
import { createTaskStore } from '../tasks/taskStore'
import { createSyncEngine, type SyncStatus } from '../sync/engine'
import { formatRoute, parseRoute, type AcrossPage, type Route } from './route'
import { markingChanges } from '../components/motion'
import { saveTyped } from './saveTyped'
import { isApp, serverFetch } from './server'

export const db = new ListHavenDB()
// Calls from the UI count as user changes, so the rows they add, move or remove animate.
export const tasks = markingChanges(createTaskStore(db, { userId: LOCAL_USER }), [
  'add', 'update', 'moveNextTo', 'moveToGroup', 'moveToList', 'move', 'indent', 'outdent', 'setDone', 'remove', 'removeDone', 'restore', 'reopen', 'uncheckAll', 'resetIfDue',
])
export const suggestions = markingChanges(createSuggestionStore(db), ['forget', 'forgetAll'])
export const lists = createListStore(db, { userId: LOCAL_USER })

/** Every API call goes through here: in the Android app to the entered server, with the device token. */
export const apiFetch = serverFetch(async () => {
  const [server, token] = await db.syncMeta.bulkGet(['server', 'token'])
  return { server: server?.value as string | undefined, token: token?.value as string | undefined }
})

/** The web address for links to share; the Android app's own origin means nothing to anybody else. */
export const webAddress = async (): Promise<string> =>
  isApp() ? ((await db.syncMeta.get('server'))?.value as string) : location.origin + location.pathname.replace(/\/+$/, '')

export const photos = createPhotoStore(db, { fetch: apiFetch, limit: () => photoCacheBytes(settings.photoCache) })

/** Not started until an account is stored or signed in (see account/account.ts). */
export const sync = createSyncEngine(db, {
  fetch: apiFetch,
  upload: photos.upload,
  onPulled: async (pulled, known) => {
    await tasks.followDue([...pulled.before.values()])
    await tasks.remindDue()
    // Browsers get these messages from the server (Web Push); the Android app notices them while it is not on the screen.
    if (window.ListHavenHost || (isApp() && document.hidden)) await (await import('./news')).tellNews(pulled, known).catch((e) => console.warn('news:', e))
  },
})
const syncState = $state<{ status: SyncStatus | null; lastSync: number | null }>({ status: null, lastSync: null })
sync.subscribe((status, lastSync) => Object.assign(syncState, { status, lastSync }))
/** Reactive status for the sidebar icon; `null` while the engine does not run. */
export const syncStatus = (): SyncStatus | null => syncState.status
/** Time (ms) of the last successful sync round, `null` before the first one. */
export const lastSync = (): number | null => syncState.lastSync

/** Unknown list types (e.g. from a newer app version) show as a plain task list. */
export const listTypeOf = (id: string): ListType => builtinListTypes.find((lt) => lt.id === id) ?? todo

/** The list type of a list, with the list's own columns or categories. */
export const typeOf = (list?: Pick<List, 'listType' | 'columns' | 'categories'>): ListType => (list ? withOwn(listTypeOf(list.listType), list) : todo)

/** A list type text in the UI language: its own, else the language file's, which has it under the English text. */
export const text = (value: Text): string => value[language] ?? t(value.en ?? '')

/** How a choice value of a field is shown (unit `pcs` → "Stk."). */
export const optionText = (field: FieldDef | undefined, value: string): string => {
  const label = field?.optionLabels?.[value]
  return label ? text(label) : value
}

/** "2 L", "6 Stk." for shopping tasks; empty when there is no quantity or unit. */
export const quantityText = (attrs: Record<string, unknown>): string =>
  [typeof attrs.quantity === 'number' ? formatQuantity(attrs.quantity, language) : attrs.quantity, typeof attrs.unit === 'string' ? optionText(shopping.fields.find((f) => f.key === 'unit'), attrs.unit) : undefined]
    .filter((v) => v !== undefined && v !== '')
    .join(' ')

/** At most this many lists side by side on wide screens. */
export const MAX_COLUMNS = 3

let current = $state<Route>(parseRoute(location.hash))
/** True when the open task was opened inside the app, so Back returns to the list instead of leaving the app. */
let taskPushed = false
/** Same for the options page. */
let settingsPushed = false
/** Same for a section of it. */
let sectionPushed = false
window.addEventListener('hashchange', () => {
  // After route.go() this event comes late, when the new page may already have the focus.
  if (location.hash !== formatRoute(current)) saveTyped()
  current = parseRoute(location.hash)
  takePostpone()
  takeAdd()
  if (!current.taskId) taskPushed = false
  if (current.page !== 'settings') settingsPushed = false
  if (!current.section) sectionPushed = false
})

export const route = {
  get current(): Route {
    return current
  },
  go(next: Route, { replace = false } = {}) {
    const hash = formatRoute(next)
    if (replace) history.replaceState(null, '', hash)
    else location.hash = hash
    current = parseRoute(hash)
  },
  openList(listId: string) {
    route.go({ listIds: [listId], taskId: null })
  },
  openPage(page: AcrossPage) {
    if (current.page !== page) route.go({ listIds: [], taskId: null, page })
  },
  openTask(taskId: string) {
    taskPushed = true
    route.go({ ...current, taskId })
  },
  closeTask() {
    if (!current.taskId) return
    // Back keeps the phone's back button and the close button in step; after a reload there is nothing to go back to.
    if (taskPushed) history.back()
    else route.go({ ...current, taskId: null }, { replace: true })
    taskPushed = false
  },
  openSettings(section?: string) {
    if (current.page === 'settings' && current.section === section) return
    if (current.page !== 'settings') settingsPushed = true
    else if (section) sectionPushed = true
    route.go({ listIds: [], taskId: null, page: 'settings', section })
  },
  /** From a section to the overview, from the overview out of the options. */
  closeSettings() {
    if (current.page !== 'settings') return
    if (current.section && !settingsPushed && !sectionPushed) return route.go({ listIds: [], taskId: null, page: 'settings' }, { replace: true })
    if (current.section && sectionPushed) {
      sectionPushed = false
      return history.back()
    }
    // No list in the address: the shell falls back to the first list.
    if (settingsPushed) history.back()
    else route.go({ listIds: [], taskId: null }, { replace: true })
    settingsPushed = false
  },
}

const INTRO_KEY = 'listhaven.intro'
/** The page to go on with, or null when there is nothing to show. */
function introPending(): number | null {
  try {
    const stored = localStorage.getItem(INTRO_KEY)
    return stored === null || stored === 'done' ? null : Number(stored) || 0
  } catch {
    return null
  }
}
/** Shows a page of the introduction, null closes it. The page is kept, so the introduction goes on after the options or a reload. */
export function setIntro(page: number | null): void {
  ui.intro = page
  try {
    localStorage.setItem(INTRO_KEY, page === null ? 'done' : String(page))
  } catch {
    // Storage blocked: it still works until the page is closed.
  }
}
/** On the first start only. */
function offerIntro(): void {
  try {
    if (localStorage.getItem(INTRO_KEY) === null) setIntro(0)
  } catch {
    // Storage blocked: without a memory it would come back on every start.
  }
}

/** First start: one empty list so the app is not blank. Tombstones count, so deleting everything does not bring them back. */
export async function seed(): Promise<void> {
  if ((await db.lists.count()) > 0) return
  await lists.create({ name: t('seed.todo'), listType: 'todo' })
  offerIntro()
}

/** What the menu of a task row needs from the row. */
export interface RowMenuFor {
  task: Task
  button: HTMLElement
  /** The row is shown in the list's own order. */
  sorted: boolean
  indent?: () => unknown
  outdent?: () => unknown
}

/** UI state that is not in the address: which list the add dialog is open for, which task a held finger wants to move, the introduction, the task that gets a new time, the open row menu, and the task whose details open at the field for a subtask. */
export const ui = $state<{ photo: (Photo & { listId: string; title: string }) | null; assign: { listId: string; value?: string; onpick: (userId?: string) => void } | null; addFor: string | null; shared: ReturnType<typeof taskFromShare> | null; move: { id: string; listId: string } | null; intro: number | null; postpone: string | null; rowMenu: RowMenuFor | null; subtaskOf: string | null }>({ photo: null, assign: null, addFor: null, shared: null, move: null, intro: introPending(), postpone: null, rowMenu: null, subtaskOf: null })

/** The address says it once: a reload shows only the task. */
function takePostpone(): void {
  if (!current.postpone) return
  ui.postpone = current.taskId
  current = { listIds: current.listIds, taskId: current.taskId }
  history.replaceState(history.state, '', formatRoute(current))
}
takePostpone()

/** `ui.addFor` for a new task whose list is chosen in the dialog. */
export const ANY_LIST = '*'

/** The installed web app was opened by the menu of its icon (`/#/add`) or by the share menu (vite.config.ts). */
function takeAdd(): void {
  const shared = sharedToWeb(location.search)
  if (location.hash !== '#/add' && !shared) return
  current = { listIds: [], taskId: null, page: 'today' }
  // Without the shared text, or a reload would offer it again.
  history.replaceState(addPushed ? { add: true } : null, '', location.pathname + formatRoute(current))
  if (ui.addFor) return // it may hold something typed
  ui.shared = shared && taskFromShare(shared)
  ui.addFor = ANY_LIST
}

// The open add dialog owns one history entry, so the phone's back button closes it instead of leaving the page.
// pushState with the same URL fires no hashchange, so the router is not involved.
let addPushed = false
// A reload with the dialog open leaves our entry on top but the dialog closed; drop it so Back is not a no-op.
if (history.state?.add) history.back()
takeAdd()
window.addEventListener('popstate', () => {
  if (addPushed && !history.state?.add && location.hash !== '#/add') {
    const open = [...document.querySelectorAll<HTMLDialogElement>('dialog[open]:not([data-closing])')]
    // The add dialog asks before it drops what was typed; it keeps its entry meanwhile.
    if (open.some((el) => !el.dispatchEvent(new Event('cancel', { cancelable: true })))) return history.pushState({ add: true }, '')
    addPushed = false
    ui.addFor = null
  }
})
/** Called from an effect in App: keeps the history entry in step with `ui.addFor`. */
export function syncAddHistory(): void {
  if (ui.addFor && !addPushed) {
    addPushed = true
    history.pushState({ add: true }, '')
  } else if (!ui.addFor && addPushed) {
    addPushed = false
    if (history.state?.add) history.back() // only if our entry is still on top
  }
}

/** Per-list auto-delete of old done tasks; runs at app start. */
export async function autoDeleteDone(): Promise<void> {
  for (const { list, member } of await lists.all()) {
    if (list.deleteDoneAfterWeeks && canEdit(member)) await tasks.purgeDone(list.id, list.deleteDoneAfterWeeks)
  }
}
