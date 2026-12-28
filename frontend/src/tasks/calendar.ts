// The calendar page as pure functions: which days a month or week shows, and what is due on each of them.
import { addDays, nextDue } from './recurrence'
import type { Task } from './task'

/** The seven days of the week around `day`, from Monday. */
export function weekOf(day: string): string[] {
  const monday = addDays(day, -((new Date(`${day}T12:00Z`).getUTCDay() + 6) % 7))
  return [0, 1, 2, 3, 4, 5, 6].map((n) => addDays(monday, n))
}

/** All days of the month of `day`, filled up to whole weeks. */
export function monthOf(day: string): string[] {
  const month = day.slice(0, 7)
  const days: string[] = []
  for (let week = weekOf(`${month}-01`); week[0].slice(0, 7) <= month; week = weekOf(addDays(week[0], 7))) days.push(...week)
  return days
}

export interface DayEntry {
  task: Task
  /** A later date of a repeating task: it comes once the dates before are ticked. */
  later: boolean
}

/** Open tasks by day from `from` to `to`, earliest time first and without a time last. */
export function byDay(tasks: Task[], from: string, to: string, today: string): Map<string, DayEntry[]> {
  const days = new Map<string, DayEntry[]>()
  const put = (day: string, entry: DayEntry) => day >= from && day <= to && days.set(day, [...(days.get(day) ?? []), entry])
  for (const task of tasks) {
    if (!task.dueDate || task.done || task.deleted) continue
    put(task.dueDate, { task, later: false })
    for (let next = task.rrule ? nextDue(task.rrule, task.dueDate) : null; next && next.due <= to; next = nextDue(next.rrule, next.due)) {
      if (next.due >= today) put(next.due, { task, later: true })
    }
  }
  const time = (e: DayEntry) => e.task.dueTime ?? '24:00'
  for (const entries of days.values()) entries.sort((a, b) => time(a).localeCompare(time(b)))
  return days
}
