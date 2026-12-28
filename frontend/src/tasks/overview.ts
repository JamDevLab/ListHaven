// Views across all lists, as pure functions: search and what is due.
import { dueKey } from '../listtypes/arrange'
import { daysBetween } from './recurrence'
import type { Task } from './task'

/** Days after today that count as "next". */
export const NEXT_DAYS = 7

/** Lower case without accents: "Müller" is found by "muller". */
const fold = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Tasks whose title, note and link together contain every word of the query: open before done, title matches before note matches. */
export function searchTasks(tasks: Task[], query: string): Task[] {
  const words = fold(query).split(/\s+/).filter(Boolean)
  if (!words.length) return []
  const rank = (t: Task) => {
    const title = fold(t.title)
    if (words.every((w) => title.includes(w))) return t.done ? 2 : 0
    const all = `${title}\n${fold(t.note ?? '')}\n${typeof t.attrs.link === 'string' ? fold(t.attrs.link) : ''}`
    return words.every((w) => all.includes(w)) ? (t.done ? 3 : 1) : -1
  }
  return tasks
    .map((task) => ({ task, rank: task.deleted ? -1 : rank(task) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank)
    .map((x) => x.task)
}

export interface DueGroups {
  overdue: Task[]
  today: Task[]
  /** Due in the `NEXT_DAYS` days after today. */
  next: Task[]
}

/** Open tasks by due date, soonest first. A task without a time counts for the whole day. */
export function groupByDue(tasks: Task[], today: string): DueGroups {
  const groups: DueGroups = { overdue: [], today: [], next: [] }
  const due = tasks.filter((t) => t.dueDate && !t.done && !t.deleted).sort((a, b) => (dueKey(a) < dueKey(b) ? -1 : dueKey(a) > dueKey(b) ? 1 : 0))
  for (const t of due) {
    const days = daysBetween(today, t.dueDate!)
    if (days < 0) groups.overdue.push(t)
    else if (days === 0) groups.today.push(t)
    else if (days <= NEXT_DAYS) groups.next.push(t)
  }
  return groups
}
