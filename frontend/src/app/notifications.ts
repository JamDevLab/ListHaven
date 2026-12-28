// Android app only: keeps the device's local notifications in step with the user's reminders, so they fire offline.
// Loaded with a dynamic import behind `isApp()`; the plugin does not exist in the browser.
import { liveQuery } from 'dexie'
import { registerPlugin, type PermissionState } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'
import { db, lists, tasks } from './app.svelte'
import { t } from '../i18n/i18n'
import { listName } from '../lists/listStore'
import { lastRing, ringId, upcomingReminders } from '../tasks/reminders'

const DEBOUNCE_MS = 1000

/** Read by Reminders.java. */
interface Planned {
  id: number
  taskId: string
  listId: string
  /** The due date it was planned for: "Done" does not tick a repeating task that has moved on since. */
  due: string
  title: string
  body: string
  at: number
  /** The labels of the buttons. */
  done: string
  move: string
}

/**
 * The notifications that should exist now, titled by task, bodied by the user's list name. The last ring of each open task
 * is among them: it may still be on the screen, or Android is late with it.
 */
async function plan(): Promise<Planned[]> {
  const reminders = await tasks.reminders()
  const found = (await db.tasks.bulkGet([...new Set(reminders.map((r) => r.taskId))])).filter((x) => !!x)
  const names = new Map((await lists.all()).map((e) => [e.list.id, listName(e)]))
  const now = Date.now()
  const open = new Map(found.filter((x) => !x.done && !x.deleted).map((x) => [x.id, x]))
  const last = reminders.flatMap(({ taskId, remindAt }) => {
    const at = lastRing(remindAt!, now)
    const task = open.get(taskId)
    return task && at !== null ? [{ taskId, at, task }] : []
  })
  return [...last, ...upcomingReminders(reminders, found, now)].map((u) => ({
    id: ringId(u.taskId, u.at),
    taskId: u.taskId,
    listId: u.task.listId,
    due: u.task.dueDate ?? '',
    title: u.task.title,
    body: names.get(u.task.listId) ?? '',
    at: u.at,
    done: t('notify.done'),
    move: t('notify.move'),
  }))
}

/** For the pages without the app around them, which have no plugin. */
export const reminderNotifications = plan

export const native = registerPlugin<{ open(): Promise<void>; schedule(options: { reminders: string }): Promise<void>; news(options: { messages: string }): Promise<void> }>('NotificationSettings')

let scheduled = '' // what the device holds now; the same plan is not sent again

/** Replaces all pending notifications and takes away those of tasks that are done or moved. Without the permission nothing is scheduled (and nothing is remembered). */
async function apply(planned: Planned[]): Promise<void> {
  if ((await LocalNotifications.checkPermissions()).display !== 'granted') return
  const keep = new Set(planned.map((p) => p.id))
  const stale = (await LocalNotifications.getDeliveredNotifications()).notifications.filter((n) => n.tag !== 'news' && !keep.has(n.id))
  if (stale.length) await LocalNotifications.removeDeliveredNotifications({ notifications: stale })
  const signature = JSON.stringify(planned)
  if (signature === scheduled) return
  // Up to 0.6.0 the plugin planned them; without this they would ring twice after the update.
  const { notifications } = await LocalNotifications.getPending()
  if (notifications.length) await LocalNotifications.cancel({ notifications: notifications.map(({ id }) => ({ id })) })
  await native.schedule({ reminders: signature })
  scheduled = signature
}

const refresh = async () => apply(await plan())

export async function startNotifications(): Promise<void> {
  // The query reads reminders, tasks and lists, so it fires after local changes and after a sync applied changes alike.
  let timer: ReturnType<typeof setTimeout> | undefined
  liveQuery(plan).subscribe({
    next: (next) => {
      clearTimeout(timer)
      timer = setTimeout(() => void apply(next).catch((e) => console.warn('notifications:', e)), DEBOUNCE_MS)
    },
    error: (e) => console.warn('notifications:', e),
  })
  // An app left open for days plans further ahead when it comes back to the front.
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && void refresh().catch((e) => console.warn('notifications:', e)))
}

export const notificationState = async (): Promise<PermissionState> => (await LocalNotifications.checkPermissions()).display

/** Asks for the notification permission (Android 13+), then schedules what was waiting. */
export async function allowNotifications(): Promise<PermissionState> {
  const { display } = await LocalNotifications.requestPermissions()
  await refresh()
  return display
}

/** Android asks only twice; after that the permission is given in the system settings. */
export const openNotificationSettings = () => native.open()
