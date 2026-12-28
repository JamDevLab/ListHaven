// Reminders as pure helpers: when a task rings, what to schedule on the device, and the date/time inputs.
import type { Reminder } from '../db/db'
import type { Task } from './task'

/** Android allows an app 500 alarms. */
export const MAX_SCHEDULED = 200
/** shortcut: a phone without an account that never opens the app falls silent after this many days; plan from a daily job if that matters. */
export const DAYS_AHEAD = 7

/** The member a task is assigned to (`local` = this user). */
export const assigneeOf = (task: Pick<Task, 'attrs'>): string | undefined => (typeof task.attrs.assignee === 'string' && task.attrs.assignee) || undefined

export interface Upcoming {
  taskId: string
  at: number
  task: Task
}

/** `at` on another day, at the same local time across a clock change. */
function plusDays(at: number, days: number): number {
  const d = new Date(at)
  d.setDate(d.getDate() + days)
  return d.getTime()
}

/** The last time an open task has rung by `now`; null when it has not yet. */
export function lastRing(remindAt: number, now: number): number | null {
  if (remindAt > now) return null
  const days = Math.floor((now - remindAt) / 864e5) + 1
  // The estimate can be off by one around a clock change.
  return [days, days - 1, days - 2].map((n) => plusDays(remindAt, n)).find((at) => at <= now) ?? remindAt
}

const isOpen = (task?: Task): task is Task => !!task && !task.deleted && !task.done

/** What to schedule: every reminder of an open task at its time and, until the task is done, again on the following days. Soonest first. */
export function upcomingReminders(reminders: Reminder[], tasks: Task[], now: number, limit = MAX_SCHEDULED): Upcoming[] {
  const byId = new Map(tasks.map((t) => [t.id, t]))
  return reminders
    .flatMap(({ taskId, remindAt, deleted }) => {
      const task = byId.get(taskId)
      if (deleted || remindAt === undefined || !isOpen(task)) return []
      const last = lastRing(remindAt, now)
      const first = last === null ? remindAt : plusDays(last, 1)
      return Array.from({ length: DAYS_AHEAD }, (_, i) => ({ taskId, at: plusDays(first, i), task }))
    })
    .sort((a, b) => a.at - b.at)
    .slice(0, limit)
}

/** Each day has its own notification: planning the next one must not take away the one still on the screen. */
export const ringId = (taskId: string, at: number): number => notificationId(`${taskId}|${fromTimestamp(at).date}`)

/** A stable positive 31-bit id for the Android notification of a task (FNV-1a hash). */
export function notificationId(taskId: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < taskId.length; i++) h = Math.imul(h ^ taskId.charCodeAt(i), 0x01000193)
  return (h >>> 0) & 0x7fffffff
}

/** `YYYY-MM-DD` and `HH:MM` in the device's time zone → UTC ms. */
export const toTimestamp = (date: string, time: string): number => new Date(`${date}T${time}`).getTime()

/** When a due task rings: at its time, 9:00 without one; null without a due date. */
export const dueAt = (task: Pick<Task, 'dueDate' | 'dueTime'>): number | null => (task.dueDate ? toTimestamp(task.dueDate, task.dueTime ?? '09:00') : null)

/** The offered time of a reminder set by hand: the due date and time; without a due date tomorrow 9:00. */
export function defaultRemindAt(task: Pick<Task, 'dueDate' | 'dueTime'>, now = new Date()): number {
  return dueAt(task) ?? new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1, 9).getTime()
}

const pad = (n: number) => String(n).padStart(2, '0')
/** UTC ms → the local date and time for the inputs. */
export function fromTimestamp(ms: number): { date: string; time: string } {
  const d = new Date(ms)
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` }
}

/** Over already: a day before today, or a time today that the clock has passed. */
export function isPast(date: string, time?: string, now = Date.now()): boolean {
  const at = fromTimestamp(now)
  return date < at.date || (date === at.date && !!time && time <= at.time)
}

/** The next even hour today that is one to three hours away; undefined late in the evening. */
export function laterToday(now: Date): string | undefined {
  const hour = 2 * Math.ceil((now.getHours() + 1 + now.getMinutes() / 60) / 2)
  return hour < 24 ? `${pad(hour)}:00` : undefined
}
