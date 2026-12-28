// Deleting and ticking happen at once; a message at the bottom offers "Undo" for a few seconds.
import { isPast } from '../tasks/reminders'
import { confirmDialog } from './ask.svelte'
import { db, tasks } from './app.svelte'
import { DONE_COLUMN } from '../listtypes/arrange'
import type { Task } from '../tasks/task'
import type { PlaceInList } from '../tasks/taskStore'
import { t } from '../i18n/i18n'
import { localToday } from '../tasks/recurrence'

export const UNDO_MS = 6000

export interface UndoOffer {
  message: string
  undo: () => Promise<void>
}

export const undoState = $state<{ current: UndoOffer | null }>({ current: null })
let timer: ReturnType<typeof setTimeout> | undefined

/** Show the undo message; a newer one replaces it (the older delete then stays). */
export function offerUndo(message: string, undo: () => Promise<void>): void {
  clearTimeout(timer)
  undoState.current = { message, undo }
  timer = setTimeout(() => (undoState.current = null), UNDO_MS)
}

export async function undoNow(): Promise<void> {
  const offer = undoState.current
  if (!offer) return
  clearTimeout(timer)
  undoState.current = null
  await offer.undo()
}

/**
 * Delete a task with undo. A task with open or done subtasks asks first, because more goes than
 * the user sees in the row. Returns false when the user cancelled.
 */
export async function deleteTask(id: string): Promise<boolean> {
  const task = await db.tasks.get(id)
  if (!task || task.deleted) return false
  const subs = (await db.tasks.where('parentId').equals(id).toArray()).filter((s) => !s.deleted).length
  if (subs > 0) {
    const ok = await confirmDialog({
      title: t('delete.withSubtasks', { n: subs }),
      message: task.title,
      confirmLabel: t('detail.delete'),
      danger: true,
    })
    if (!ok) return false
  }
  const ids = await tasks.remove(id)
  offerUndo(t('undo.deleted', { title: task.title }), () => tasks.restore(ids))
  return true
}

/** Tick or untick a task; ticking offers "Undo" too (a done task leaves the open part of the list). */
export async function setDone(id: string, title: string, done: boolean): Promise<void> {
  const undoTick = await tasks.setDone(id, done)
  if (done) offerUndo(t('undo.done', { title }), undoTick ?? (() => tasks.setDone(id, false).then(() => {})))
}

/** Due today, with undo: it may replace another date. */
export async function setDueToday({ id, title, dueDate, dueTime }: Task): Promise<void> {
  const today = localToday()
  if (dueDate === today) return
  await tasks.update(id, { dueDate: today, dueTime: isPast(today, dueTime) ? undefined : dueTime })
  offerUndo(t('undo.dueToday', { title }), () => tasks.update(id, { dueDate, dueTime }))
}

/** Dragged to another day in the calendar; `label` names it in the message. */
export async function setDue(id: string, day: string, label: string): Promise<void> {
  const task = await db.tasks.get(id)
  if (task && task.dueDate !== day) await postpone(task, day, isPast(day, task.dueTime) ? undefined : task.dueTime, label)
}

/** Another due date and time. */
export async function postpone({ id, title, dueDate, dueTime }: Task, day: string, time: string | undefined, label: string): Promise<void> {
  await tasks.update(id, { dueDate: day, dueTime: time })
  offerUndo(t('undo.due', { title, day: label }), () => tasks.update(id, { dueDate, dueTime }))
}

export async function deleteDoneTasks(listId: string): Promise<void> {
  const ids = await tasks.removeDone(listId)
  if (ids.length) offerUndo(t('undo.deletedDone', { n: ids.length }), () => tasks.restore(ids))
}

/** Move tasks to another list, with undo. Put into the last column of a board, they are ticked too. */
export async function moveTasks(ids: string[], listId: string, name: string, at?: PlaceInList): Promise<void> {
  const done = at?.group === DONE_COLUMN
  const open = (await db.tasks.bulkGet(ids)).filter((x) => x && !x.done).map((x) => x!.id)
  const undo = await tasks.moveToList(ids, listId, done ? {} : at)
  const ticks = done ? await Promise.all(open.map(async (id) => (await tasks.setDone(id, true)) ?? (() => tasks.setDone(id, false)))) : []
  offerUndo(t('undo.moved', { name }), async () => {
    for (const untick of ticks) await untick()
    await undo()
  })
}

/** Module "reset", by hand: open every done task of the list again (one undo for all). */
export async function uncheckAllTasks(listId: string): Promise<void> {
  const undo = await tasks.uncheckAll(listId)
  if (undo) offerUndo(t('undo.unchecked'), undo)
}
