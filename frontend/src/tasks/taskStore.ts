import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import type { ListHavenDB, Reminder } from '../db/db'
import { daysBetween, localToday, nextDue } from './recurrence'
import { groupOf } from '../listtypes/arrange'
import { builtinListTypes } from '../listtypes/builtin'
import { withOwn } from '../listtypes/categories'
import { periodStart, resetDue, type ResetEvery } from '../listtypes/reset'
import { translateTags } from '../lists/tags'
import { normalize } from '../listtypes/suggestions'
import { createDueReminders } from './dueReminders'
import { createSuggestionStore } from './suggestionStore'
import type { Task } from './task'

export interface NewTask {
  title: string
  parentId?: string | null
  note?: string
  dueDate?: string
  dueTime?: string
  rrule?: string
  attrs?: Record<string, unknown>
  icon?: string
}

/** Editable details; a key set to `undefined` removes that detail. */
export type TaskChanges = Partial<Pick<Task, 'title' | 'note' | 'dueDate' | 'dueTime' | 'attrs' | 'icon' | 'rrule'>>

/** Where a moved task goes in its new list: next to a task there (and into its group), or into a group. */
export interface PlaceInList {
  next?: { id: string; place: 'before' | 'after' }
  group?: string
}

export interface TaskStoreOptions {
  /** Member who acts; recorded as Done by and owner of stars. */
  userId: string
  /** ISO timestamp; injectable for tests. */
  now?: () => string
}

const byPosition = (a: Task, b: Task) => (a.position < b.position ? -1 : a.position > b.position ? 1 : 0)

/** Key that sorts directly after `after` (or first when `null`) among sorted `siblings`. */
function keyAfter(siblings: Task[], after: Task | null): string {
  if (!after) return generateKeyBetween(null, siblings[0]?.position ?? null)
  // Skip siblings with the same key (possible after offline inserts on two devices).
  const next = siblings.find((s) => s.position > after.position)
  return generateKeyBetween(after.position, next?.position ?? null)
}

export function createTaskStore(db: ListHavenDB, { userId, now = () => new Date().toISOString() }: TaskStoreOptions) {
  /** Alive tasks with the same list and parent, in position order. */
  async function siblings(listId: string, parentId: string | null, exceptId?: string): Promise<Task[]> {
    const all = await db.tasks.where('listId').equals(listId).toArray()
    return all
      .filter((t) => !t.deleted && (t.parentId ?? null) === parentId && t.id !== exceptId)
      .sort(byPosition)
  }

  /** The list type that groups the list's tasks, with its own columns or categories. */
  async function typeOf(listId: string) {
    const list = await db.lists.get(listId)
    const type = builtinListTypes.find((lt) => lt.id === list?.listType)
    return type && withOwn(type, list)
  }

  /**
   * Module "reset": every done task of the list (before `before`, a time in ms, when given) becomes open again;
   * nothing is deleted. Returns the function that ticks them again, or `null` when nothing was done.
   */
  async function uncheckAll(listId: string, before?: number): Promise<(() => Promise<void>) | null> {
    const was = await db.transaction('rw', db.tasks, async () => {
      const done = (await db.tasks.where('listId').equals(listId).toArray()).filter(
        (t) => !t.deleted && t.done && (before === undefined || !t.doneAt || Date.parse(t.doneAt) < before),
      )
      await db.tasks.bulkUpdate(done.map((t) => ({ key: t.id, changes: { done: false, doneAt: undefined, doneBy: undefined } })))
      return done
    })
    if (!was.length) return null
    return async () => {
      await db.tasks.bulkUpdate(was.map((t) => ({ key: t.id, changes: { done: true, doneAt: t.doneAt, doneBy: t.doneBy } })))
    }
  }

  const suggestions = createSuggestionStore(db, { now: () => Date.parse(now()) })
  const { ringWhenDue, dueChanged, followDue, remindDue } = createDueReminders(db, userId, now)
  /** Shopping lists remember what is added and ticked; other lists do not. */
  async function remembers(listId: string): Promise<boolean> {
    const type = (await db.lists.get(listId))?.listType
    return !!builtinListTypes.find((lt) => lt.id === type)?.suggestions
  }

  async function get(id: string): Promise<Task> {
    const task = await db.tasks.get(id)
    if (!task) throw new Error(`Unknown task ${id}`)
    return task
  }

  return {
    /** Alive tasks of a list, unordered; use `arrangeTasks` to show them. */
    async tasksOf(listId: string): Promise<Task[]> {
      return (await db.tasks.where('listId').equals(listId).toArray()).filter((t) => !t.deleted)
    },

    async add(listId: string, input: NewTask, { at = 'top' }: { at?: 'top' | 'bottom' } = {}): Promise<Task> {
      const parentId = input.parentId ?? null
      if (parentId !== null) {
        const parent = await db.tasks.get(parentId)
        // One level only, and only within the same list.
        if (!parent || parent.deleted || parent.listId !== listId || parent.parentId !== null) {
          throw new Error(`Task ${parentId} cannot have subtasks in list ${listId}`)
        }
      }
      const remember = parentId === null && (await remembers(listId))
      // Fill from the tasks that exist now, before this one is added and counted below.
      if (remember) await suggestions.ensureFilled(listId)
      const sibs = await siblings(listId, parentId)
      const position = at === 'top' ? keyAfter(sibs, null) : keyAfter(sibs, sibs.at(-1) ?? null)
      const task: Task = {
        id: crypto.randomUUID(),
        listId,
        parentId,
        title: input.title,
        done: false,
        position,
        attrs: input.attrs ?? {},
        createdBy: userId,
        createdAt: now(),
        ...(input.note !== undefined && { note: input.note }),
        ...(input.dueDate !== undefined && { dueDate: input.dueDate }),
        ...(input.dueTime !== undefined && { dueTime: input.dueTime }),
        ...(input.rrule !== undefined && { rrule: input.rrule }),
        ...(input.icon !== undefined && { icon: input.icon }),
      }
      await db.transaction('rw', db.tasks, db.reminders, async () => {
        await db.tasks.add(task)
        if (task.dueDate) await ringWhenDue(task)
      })
      if (remember) await suggestions.noteUse(task)
      return task
    },

    /** The open or done task of a list with the same normalized title, if any (shopping duplicates). */
    async duplicateOf(listId: string, title: string): Promise<Task | undefined> {
      const name = normalize(title)
      return (await this.tasksOf(listId)).find((t) => t.parentId === null && normalize(t.title) === name)
    },

    /** Open a done task again, with new field values merged into its own (e.g. a new quantity). */
    async reopen(id: string, attrs: Record<string, unknown> = {}): Promise<void> {
      await db.transaction('rw', db.tasks, async () => {
        const { doneAt: _at, doneBy: _by, ...task } = await get(id)
        await db.tasks.put({ ...task, done: false, attrs: { ...task.attrs, ...attrs } })
      })
    },

    async update(id: string, changes: TaskChanges): Promise<void> {
      const before = await db.transaction('rw', db.tasks, db.reminders, async () => {
        const old = await get(id)
        // Dexie removes a property whose new value is undefined.
        await db.tasks.update(id, changes)
        await dueChanged(old, await get(id))
        return old
      })
      if (before.parentId === null && ('icon' in changes || changes.attrs) && (await remembers(before.listId))) await suggestions.learn(before, await get(id))
    },

    /** Place a task directly before or after one of its siblings. */
    async moveNextTo(id: string, targetId: string, place: 'before' | 'after'): Promise<void> {
      await db.transaction('rw', db.tasks, async () => {
        const task = await get(id)
        const sibs = await siblings(task.listId, task.parentId, id)
        const at = sibs.findIndex((s) => s.id === targetId)
        if (at < 0) throw new Error(`Task ${targetId} is not a sibling of ${id}`)
        await db.tasks.update(id, { position: keyAfter(sibs, place === 'after' ? sibs[at] : (sibs[at - 1] ?? null)) })
      })
    },

    /** Before all its siblings, and so first in its group too. */
    async moveToTop(id: string): Promise<void> {
      await db.transaction('rw', db.tasks, async () => {
        const task = await get(id)
        await db.tasks.update(id, { position: keyAfter(await siblings(task.listId, task.parentId, id), null) })
      })
    },

    /** Move a task into a group (`attrs[key]`), open; next to a task there, to the end, or leaving its place in the own order. */
    async moveToGroup(id: string, key: string, value: string, to: { id: string; place: 'before' | 'after' } | 'end' | 'keep'): Promise<void> {
      await db.transaction('rw', db.tasks, async () => {
        const { doneAt: _at, doneBy: _by, ...task } = await get(id)
        const sibs = await siblings(task.listId, task.parentId, id)
        let position = task.position
        if (to === 'end') position = keyAfter(sibs, sibs.at(-1) ?? null)
        else if (to !== 'keep') {
          const at = sibs.findIndex((s) => s.id === to.id)
          if (at < 0) throw new Error(`Task ${to.id} is not a sibling of ${id}`)
          position = keyAfter(sibs, to.place === 'after' ? sibs[at] : (sibs[at - 1] ?? null))
        }
        await db.tasks.put({ ...task, done: false, position, attrs: { ...task.attrs, [key]: value } })
      })
    },

    /**
     * Move tasks with their subtasks to another list, in their present order, to `at` or else the end where that list adds new tasks.
     * A subtask moved without its task becomes a task. Returns the function that moves everything back.
     */
    async moveToList(ids: string[], listId: string, { next, group }: PlaceInList = {}): Promise<() => Promise<void>> {
      const was = await db.transaction('rw', db.tasks, db.lists, async () => {
        const target = await db.lists.get(listId)
        if (!target || target.deleted) throw new Error(`Unknown list ${listId}`)
        const chosen = new Set(ids)
        const picked = (await db.tasks.bulkGet(ids))
          .filter((t): t is Task => !!t && !t.deleted && t.listId !== listId && !chosen.has(t.parentId ?? ''))
          .sort(byPosition)
        const subs = await db.tasks.where('parentId').anyOf(picked.map((t) => t.id)).toArray()
        const there = await siblings(listId, null)
        const at = there.findIndex((s) => s.id === next?.id)
        const before = next?.place === 'after' ? there[at] : there[at - 1]
        const type = await typeOf(listId)
        const value = type && at >= 0 ? groupOf(there[at], type) : group
        const inGroup = type?.groupBy && value != null ? { [type.groupBy]: value } : null
        const keys = at >= 0
          ? generateNKeysBetween(before?.position ?? null, there.find((s) => s.position > (before?.position ?? ''))?.position ?? null, picked.length)
          : target.addToTop
          ? generateNKeysBetween(null, there[0]?.position ?? null, picked.length)
          : generateNKeysBetween(there.at(-1)?.position ?? null, null, picked.length)
        const from = new Map((await db.lists.bulkGet([...new Set(picked.map((t) => t.listId))])).map((l) => [l?.id, l?.tags]))
        const moved = (t: Task) => {
          const { assignee, ...attrs } = t.attrs // the other list has other members
          if (attrs.tags !== undefined) attrs.tags = translateTags(attrs.tags, from.get(t.listId), target.tags)
          return { listId, ...((assignee !== undefined || attrs.tags !== undefined) && { attrs }) }
        }
        await db.tasks.bulkUpdate([
          ...picked.map((t, i) => {
            const changes = moved(t)
            return { key: t.id, changes: { ...changes, parentId: null, position: keys[i], ...(inGroup && { attrs: { ...(changes.attrs ?? t.attrs), ...inGroup } }) } }
          }),
          ...subs.map((s) => ({ key: s.id, changes: moved(s) })),
        ])
        return [...picked, ...subs]
      })
      return async () => {
        await db.tasks.bulkUpdate(was.map((t) => ({ key: t.id, changes: { listId: t.listId, parentId: t.parentId, position: t.position, ...((t.attrs.tags !== undefined || t.attrs.assignee !== undefined || next || group) && { attrs: t.attrs }) } })))
      }
    },

    /** Move a task one place up or down among the open siblings shown with it (same group; done tasks are apart). Returns false at the edge. */
    async move(id: string, direction: 'up' | 'down'): Promise<boolean> {
      return db.transaction('rw', db.tasks, db.lists, async () => {
        const task = await get(id)
        const others = await siblings(task.listId, task.parentId, id)
        const type = task.parentId === null ? await typeOf(task.listId) : undefined
        const open = others.filter((t) => !t.done && (!type || groupOf(t, type) === groupOf(task, type)))
        const target =
          direction === 'up'
            ? open.filter((t) => t.position < task.position).at(-1)
            : open.find((t) => t.position > task.position)
        if (!target) return false
        const after = direction === 'up' ? (others[others.indexOf(target) - 1] ?? null) : target
        await db.tasks.update(id, { position: keyAfter(others, after) })
        return true
      })
    },

    /**
     * Make a task the last subtask of the open task shown above it, in the same group (one level only).
     * Returns false and changes nothing when that is not allowed.
     */
    async indent(id: string): Promise<boolean> {
      return db.transaction('rw', db.tasks, db.lists, async () => {
        const task = await get(id)
        if (task.parentId !== null || task.done) return false
        if ((await siblings(task.listId, id)).length > 0) return false
        const type = await typeOf(task.listId)
        const above = (await siblings(task.listId, null)).filter((t) => !t.done && t.position < task.position && (!type || groupOf(t, type) === groupOf(task, type))).at(-1)
        if (!above) return false
        const subs = await siblings(task.listId, above.id)
        await db.tasks.update(id, { parentId: above.id, position: keyAfter(subs, subs.at(-1) ?? null) })
        return true
      })
    },

    /** Make a subtask a task again, placed directly after its former task; on a board in the same column. */
    async outdent(id: string): Promise<boolean> {
      return db.transaction('rw', db.tasks, db.lists, async () => {
        const task = await get(id)
        if (task.parentId === null) return false
        const parent = await get(task.parentId)
        const tops = await siblings(task.listId, null)
        const type = await typeOf(task.listId)
        await db.tasks.update(id, { parentId: null, position: keyAfter(tops, parent), ...(type?.board && { attrs: { ...task.attrs, [type.groupBy!]: groupOf(parent, type) } }) })
        return true
      })
    },

    /**
     * Tick or untick. Ticking a recurring task keeps it open: the due date moves to the next one, this user's
     * reminder moves by the same days and `lastDone*` is set. Returns the function that undoes such a tick, else `null`.
     */
    async setDone(id: string, done: boolean): Promise<(() => Promise<void>) | null> {
      let ticked: Task | undefined
      const undo = await db.transaction('rw', db.tasks, db.reminders, async () => {
        const task = await get(id)
        const today = localToday(new Date(now()))
        const next = done && task.rrule && !task.done ? nextDue(task.rrule, task.dueDate, today) : null
        if (done && !task.done && task.parentId === null) ticked = task
        if (next) {
          const reminder = await db.reminders.get([id, userId])
          const days = daysBetween(task.dueDate ?? today, next.due)
          await db.tasks.update(id, { dueDate: next.due, rrule: next.rrule, lastDoneAt: now(), lastDoneBy: userId })
          if (reminder?.remindAt && !reminder.deleted) {
            // Local time of day stays the same across a clock change.
            const at = new Date(reminder.remindAt)
            at.setDate(at.getDate() + days)
            await db.reminders.put({ ...reminder, remindAt: at.getTime() })
          } else if (!task.dueDate) await ringWhenDue(await get(id))
          return async () => {
            await db.transaction('rw', db.tasks, db.reminders, async () => {
              await db.tasks.update(id, { dueDate: task.dueDate, rrule: task.rrule, lastDoneAt: task.lastDoneAt, lastDoneBy: task.lastDoneBy })
              if (reminder) await db.reminders.put(reminder)
            })
          }
        }
        const { doneAt: _at, doneBy: _by, ...rest } = task
        await db.tasks.put(done ? { ...rest, done, doneAt: now(), doneBy: userId } : { ...rest, done })
        return null
      })
      if (ticked && (await remembers(ticked.listId))) {
        await suggestions.ensureFilled(ticked.listId)
        await suggestions.noteUse(ticked)
      }
      return undo
    },

    followDue,
    remindDue,

    /** A reminder set by hand, apart from the due date (a viewer may set their own); `null` turns it off. */
    /** Hands the task to a member; without one, to nobody. */
    async assign(id: string, userId?: string): Promise<void> {
      const task = await db.tasks.get(id)
      if (!task) return
      const { assignee: _old, ...attrs } = task.attrs
      await this.update(id, { attrs: { ...attrs, ...(userId && { assignee: userId }) } })
    },
    async setReminder(taskId: string, remindAt: number | null): Promise<void> {
      await db.reminders.put(remindAt === null ? { taskId, userId, deleted: true } : { taskId, userId, remindAt, deleted: false })
    },

    /** This user's reminders that are on, by task id. */
    async reminders(): Promise<Reminder[]> {
      return (await db.reminders.where('userId').equals(userId).toArray()).filter((r) => !r.deleted && r.remindAt !== undefined)
    },

    /**
     * Delete a task and its subtasks; tombstones stay so other devices learn about the delete.
     * Returns the ids it deleted (for `restore`).
     */
    async remove(id: string): Promise<string[]> {
      return db.transaction('rw', db.tasks, async () => {
        const subs = (await db.tasks.where('parentId').equals(id).toArray()).filter((t) => !t.deleted).map((t) => t.id)
        const ids = [id, ...subs]
        await db.tasks.bulkUpdate(ids.map((key) => ({ key, changes: { deleted: true } })))
        return ids
      })
    },

    /** Delete every done task of a list (and the subtasks of done tasks). Returns the ids it deleted. */
    async removeDone(listId: string): Promise<string[]> {
      return db.transaction('rw', db.tasks, async () => {
        const alive = (await db.tasks.where('listId').equals(listId).toArray()).filter((t) => !t.deleted)
        const doneIds = new Set(alive.filter((t) => t.done).map((t) => t.id))
        const gone = alive.filter((t) => doneIds.has(t.id) || (t.parentId !== null && doneIds.has(t.parentId)))
        await db.tasks.bulkUpdate(gone.map((t) => ({ key: t.id, changes: { deleted: true } })))
        return gone.map((t) => t.id)
      })
    },

    /** Delete tasks done more than `weeks` ago (and their subtasks); the per-list auto-delete. Returns the ids. */
    async purgeDone(listId: string, weeks: number): Promise<string[]> {
      const cutoff = new Date(Date.parse(now()) - weeks * 7 * 24 * 3600 * 1000).toISOString()
      return db.transaction('rw', db.tasks, async () => {
        const alive = (await db.tasks.where('listId').equals(listId).toArray()).filter((t) => !t.deleted)
        const oldIds = new Set(alive.filter((t) => t.done && t.doneAt && t.doneAt < cutoff).map((t) => t.id))
        const gone = alive.filter((t) => oldIds.has(t.id) || (t.parentId !== null && oldIds.has(t.parentId)))
        await db.tasks.bulkUpdate(gone.map((t) => ({ key: t.id, changes: { deleted: true } })))
        return gone.map((t) => t.id)
      })
    },

    uncheckAll,

    /**
     * Automatic reset of a daily / weekly list: when the last reset (`lists.lastResetAt`, synced) lies before the
     * current period, tasks ticked before the period began become open and `lastResetAt` is set. Tasks ticked in
     * the period stay (another device may just have reset and the user ticked since). Viewers never reset.
     */
    async resetIfDue(listId: string, every: ResetEvery): Promise<void> {
      if ((await db.listMembers.get([listId, userId]))?.role === 'viewer' || every === 'off') return
      const at = Date.parse(now())
      const list = await db.lists.get(listId)
      if (!list || list.deleted || !resetDue(list.lastResetAt, every, at)) return
      await uncheckAll(listId, periodStart(every, at))
      await db.lists.update(listId, { lastResetAt: at })
    },

    /** Undo a delete: bring back the tasks a `remove` or `removeDone` returned. */
    async restore(ids: string[]): Promise<void> {
      await db.tasks.bulkUpdate(ids.map((key) => ({ key, changes: { deleted: undefined } })))
    },

    /** Deleted tasks of a list, last ticked or created first. Subtasks of a deleted task are left out: they come back with it. */
    async deletedOf(listId: string): Promise<Task[]> {
      const gone = new Map((await db.tasks.where('listId').equals(listId).toArray()).filter((t) => t.deleted).map((t) => [t.id, t]))
      const at = (t: Task) => t.doneAt ?? t.createdAt ?? ''
      return [...gone.values()].filter((t) => !gone.has(t.parentId ?? '')).sort((a, b) => at(b).localeCompare(at(a)))
    },

    /**
     * Bring a deleted task back with all its deleted subtasks. A done one comes back open: the automatic delete
     * would take it away again at the next start.
     */
    async restoreDeleted(id: string): Promise<void> {
      await db.transaction('rw', db.tasks, async () => {
        const task = await get(id)
        const subs = (await db.tasks.where('parentId').equals(id).toArray()).filter((t) => t.deleted)
        const changes = { deleted: undefined, ...(task.done && { done: false, doneAt: undefined, doneBy: undefined }) }
        await db.tasks.bulkUpdate([task, ...subs].map((t) => ({ key: t.id, changes })))
      })
    },

    /** Stars belong to one user; other members never see them. */
    async setStar(taskId: string, starred: boolean): Promise<void> {
      await db.taskStars.put({ taskId, userId, starredAt: now(), deleted: !starred })
    },

    /** Starred tasks of this user that still exist (not deleted, list not deleted). */
    async starredIds(): Promise<string[]> {
      const ids = (await db.taskStars.where('userId').equals(userId).toArray()).filter((s) => !s.deleted).map((s) => s.taskId)
      const tasks = (await db.tasks.bulkGet(ids)).filter((t): t is Task => !!t && !t.deleted)
      const deletedLists = new Set(
        (await db.lists.bulkGet([...new Set(tasks.map((t) => t.listId))])).filter((l) => l?.deleted).map((l) => l!.id),
      )
      return tasks.filter((t) => !deletedLists.has(t.listId)).map((t) => t.id)
    },
  }
}

export type TaskStore = ReturnType<typeof createTaskStore>
