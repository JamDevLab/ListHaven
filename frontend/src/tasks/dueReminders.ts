// The due date is the reminder: whoever sets it (or the member the task is assigned to) is reminded then. It is kept as
// a reminder row in UTC, because the server does not know the user's time zone.
import type { ListHavenDB } from '../db/db'
import { localToday } from './recurrence'
import { assigneeOf, dueAt } from './reminders'
import type { Task } from './task'

export function createDueReminders(db: ListHavenDB, userId: string, now: () => string) {
  /** Sets this user's reminder to the due date; off without one, or when the task is assigned to someone else. */
  async function ringWhenDue(task: Task): Promise<void> {
    const at = (assigneeOf(task) ?? userId) === userId ? dueAt(task) : null
    if (at !== null) await db.reminders.put({ taskId: task.id, userId, remindAt: at, deleted: false })
    else if (await db.reminders.get([task.id, userId])) await db.reminders.put({ taskId: task.id, userId, deleted: true })
  }

  return {
    ringWhenDue,

    /** After a change to the due date or the assignee. */
    async dueChanged(before: Task, after: Task): Promise<void> {
      if (dueAt(before) !== dueAt(after) || assigneeOf(before) !== assigneeOf(after)) await ringWhenDue(after)
    },

    /** Tasks other members changed (`before` = as they were): my reminder follows the due date, and starts or ends with the assignment. */
    async followDue(before: Task[]): Promise<void> {
      await db.transaction('rw', db.tasks, db.reminders, async () => {
        for (const old of before) {
          const task = await db.tasks.get(old.id)
          if (!task || task.deleted) continue
          const reminder = await db.reminders.get([old.id, userId])
          const assigned = assigneeOf(task) !== assigneeOf(old) && assigneeOf(task) !== undefined
          const followed = !!reminder && !reminder.deleted && reminder.remindAt === dueAt(old) && dueAt(task) !== dueAt(old)
          if (assigned || followed) await ringWhenDue(task)
        }
      })
    },

    /** Tasks that got their date elsewhere (an import, CalDAV, the REST API, an older version): those still to come ring too. */
    async remindDue(): Promise<void> {
      const at = Date.parse(now())
      await db.transaction('rw', db.tasks, db.reminders, async () => {
        const due = await db.tasks
          .where('dueDate')
          .aboveOrEqual(localToday(new Date(at)))
          .filter((t) => !t.deleted && !t.done && (assigneeOf(t) ?? t.createdBy ?? userId) === userId && dueAt(t)! > at)
          .toArray()
        const known = await db.reminders.bulkGet(due.map((t): [string, string] => [t.id, userId]))
        await db.reminders.bulkPut(due.filter((_, i) => !known[i]).map((t) => ({ taskId: t.id, userId, remindAt: dueAt(t)!, deleted: false })))
      })
    },
  }
}
