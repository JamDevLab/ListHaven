import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { arrangeTasks } from '../listtypes/arrange'
import { todo } from '../listtypes/builtin'
import { createTaskStore, type TaskStore } from './taskStore'

let db: ListHavenDB
let store: TaskStore
let dbCount = 0

beforeEach(() => {
  db = new ListHavenDB(`test-${++dbCount}`)
  store = createTaskStore(db, { userId: 'me', now: () => '2026-11-24T12:00:00.000Z' })
})

/** Titles in display order: open tasks with subtasks in brackets, then `| done…`. */
async function view(listId = 'l1') {
  const a = arrangeTasks(await store.tasksOf(listId), todo)
  const node = (x: { task: { title: string }; subtasks: { title: string }[] }) =>
    x.subtasks.length ? `${x.task.title}[${x.subtasks.map((s) => s.title).join(',')}]` : x.task.title
  const open = a.sections.flatMap((s) => s.tasks.map(node))
  return a.done.length ? [...open, '|', ...a.done.map(node)].join(' ') : open.join(' ')
}

describe('adding and moving', () => {
  it('adds new tasks on top or at the bottom', async () => {
    await store.add('l1', { title: 'B' })
    await store.add('l1', { title: 'A' }, { at: 'top' })
    await store.add('l1', { title: 'C' }, { at: 'bottom' })
    expect(await view()).toBe('A B C')
  })

  it('keeps lists apart and gives every task an id', async () => {
    const a = await store.add('l1', { title: 'A' })
    await store.add('l2', { title: 'Other' })
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/)
    expect(await view('l1')).toBe('A')
  })

  it('stores extra field values and due date', async () => {
    const t = await store.add('l1', { title: 'Milk', attrs: { quantity: 2 }, dueDate: '2026-11-25' })
    expect((await store.tasksOf('l1'))[0]).toMatchObject({ id: t.id, attrs: { quantity: 2 }, dueDate: '2026-11-25', done: false })
  })

  it('moves a task directly after another one, or to the top', async () => {
    const a = await store.add('l1', { title: 'A' }, { at: 'bottom' })
    const b = await store.add('l1', { title: 'B' }, { at: 'bottom' })
    const c = await store.add('l1', { title: 'C' }, { at: 'bottom' })
    await store.moveNextTo(a.id, c.id, 'after')
    expect(await view()).toBe('B C A')
    await store.moveNextTo(c.id, b.id, 'before')
    expect(await view()).toBe('C B A')
    await store.moveToTop(a.id)
    expect(await view()).toBe('A C B')
    await store.moveToTop(a.id)
    expect(await view()).toBe('A C B')
  })

  it('moves a task into a group: next to a task, to the end or in place, and opens a done one', async () => {
    const a = await store.add('l1', { title: 'A', attrs: { price: 1 } }, { at: 'bottom' })
    const b = await store.add('l1', { title: 'B' }, { at: 'bottom' })
    await store.add('l1', { title: 'C' }, { at: 'bottom' })
    await store.moveToGroup(a.id, 'stage', 'doing', { id: b.id, place: 'after' })
    expect(await view()).toBe('B A C')
    await store.setDone(b.id, true)
    await store.moveToGroup(b.id, 'stage', 'doing', 'end')
    expect(await view()).toBe('A C B')
    await store.moveToGroup(a.id, 'stage', 'open', 'keep')
    expect(await view()).toBe('A C B')
    expect(await db.tasks.get(a.id)).toMatchObject({ attrs: { price: 1, stage: 'open' } })
    const opened = await db.tasks.get(b.id)
    expect(opened).toMatchObject({ done: false, attrs: { stage: 'doing' } })
    expect(opened).not.toHaveProperty('doneAt')
  })

  it('keeps the order after many inserts at the same spot', async () => {
    const first = await store.add('l1', { title: '0' }, { at: 'bottom' })
    await store.add('l1', { title: 'end' }, { at: 'bottom' })
    let prev = first
    for (let i = 1; i <= 50; i++) {
      const t = await store.add('l1', { title: String(i) }, { at: 'bottom' })
      await store.moveNextTo(t.id, prev.id, 'after')
      prev = t
    }
    expect(await view()).toBe([...Array(51).keys()].join(' ') + ' end')
  })
})

describe('moving to another list', () => {
  const list = (id: string, addToTop: boolean) => db.lists.add({ id, name: id, listType: 'todo', extraFields: [], addToTop, deleteDoneAfterWeeks: null })

  it('takes subtasks along, keeps the order and can be undone', async () => {
    await list('l2', true)
    await list('l3', false)
    await store.add('l2', { title: 'X' })
    await store.add('l3', { title: 'Y' })
    const a = await store.add('l1', { title: 'A' }, { at: 'bottom' })
    await store.add('l1', { title: 'B' }, { at: 'bottom' })
    const c = await store.add('l1', { title: 'C' }, { at: 'bottom' })
    const sub = await store.add('l1', { title: 'a1', parentId: a.id })

    const undo = await store.moveToList([c.id, a.id, sub.id], 'l2')
    expect([await view('l1'), await view('l2')]).toEqual(['B', 'A[a1] C X'])
    await undo()
    expect([await view('l1'), await view('l2')]).toEqual(['A[a1] B C', 'X'])

    await store.moveToList([sub.id, c.id], 'l3')
    expect([await view('l1'), await view('l3')]).toEqual(['A B', 'Y a1 C'])
  })

  it('takes a tag over by its name, and back again', async () => {
    await list('l1', true)
    await list('l2', true)
    await db.lists.update('l1', { tags: [{ id: 'b1', name: 'Bug', color: 'red' }] })
    await db.lists.update('l2', { tags: [{ id: 'b2', name: 'bug', color: 'blue' }] })
    const a = await store.add('l1', { title: 'A', attrs: { tags: ['b1'], quantity: 2 } })
    const undo = await store.moveToList([a.id], 'l2')
    expect((await db.tasks.get(a.id))!.attrs).toEqual({ tags: ['b2'], quantity: 2 })
    await undo()
    expect((await db.tasks.get(a.id))!.attrs).toEqual({ tags: ['b1'], quantity: 2 })
  })

  it('goes next to a task and into its group, and back again', async () => {
    await list('l1', true)
    await db.lists.put({ id: 'b', name: 'b', listType: 'board', addToTop: false, icon: 'x' } as never)
    const [x, y] = [await store.add('b', { title: 'X', attrs: { stage: 'doing' } }, { at: 'bottom' }), await store.add('b', { title: 'Y' }, { at: 'bottom' })]
    const a = await store.add('l1', { title: 'A', attrs: { quantity: 2 } })
    const undo = await store.moveToList([a.id], 'b', { next: { id: x.id, place: 'after' } })
    expect((await db.tasks.get(a.id))!.attrs).toEqual({ quantity: 2, stage: 'doing' })
    expect(await view('b')).toBe('X A Y')
    await undo()
    expect((await db.tasks.get(a.id))!.attrs).toEqual({ quantity: 2 })
    await store.moveToList([a.id], 'b', { next: { id: x.id, place: 'before' } })
    expect(await view('b')).toBe('A X Y')
    await store.moveToList([y.id], 'l1')
    await store.moveToList([y.id], 'b', { group: 'doing' })
    expect((await db.tasks.get(y.id))!.attrs.stage).toBe('doing')
  })

  it('refuses a list that is gone', async () => {
    const a = await store.add('l1', { title: 'A' })
    await expect(store.moveToList([a.id], 'nope')).rejects.toThrow()
    expect(await view()).toBe('A')
  })
})

describe('indent and outdent', () => {
  async function abc(...titles: string[]) {
    const out: Record<string, string> = {}
    for (const title of titles) out[title] = (await store.add('l1', { title }, { at: 'bottom' })).id
    return out
  }

  it('makes a task the last subtask of the open task above it', async () => {
    const t = await abc('A', 'B', 'C')
    expect(await store.indent(t.B)).toBe(true)
    expect(await view()).toBe('A[B] C')
    expect(await store.indent(t.C)).toBe(true)
    expect(await view()).toBe('A[B,C]')
  })

  it('skips done tasks when looking for the task above', async () => {
    const t = await abc('A', 'X', 'B')
    await store.setDone(t.X, true)
    expect(await store.indent(t.B)).toBe(true)
    expect(await view()).toBe('A[B] | X')
  })

  it('refuses the first task, a task with subtasks and a subtask (one level only)', async () => {
    const t = await abc('A', 'B', 'C')
    expect(await store.indent(t.A)).toBe(false)
    await store.indent(t.C) // B[C]
    expect(await store.indent(t.B)).toBe(false)
    expect(await store.indent(t.C)).toBe(false)
    expect(await view()).toBe('A B[C]')
  })

  it('puts an outdented subtask directly after its former task', async () => {
    const t = await abc('A', 'B', 'C', 'D')
    await store.indent(t.B)
    await store.indent(t.C) // A[B,C] D
    expect(await store.outdent(t.B)).toBe(true)
    expect(await view()).toBe('A[C] B D')
    expect(await store.outdent(t.D)).toBe(false)
  })

  it('stays within the column of a board', async () => {
    await db.lists.add({ id: 'l1', name: 'Board', listType: 'board', extraFields: [], addToTop: false, deleteDoneAfterWeeks: null })
    const add = async (title: string, stage?: string) => (await store.add('l1', { title, attrs: { price: 1, ...(stage && { stage }) } }, { at: 'bottom' })).id
    const [a, b, c, d] = [await add('A', 'doing'), await add('B'), await add('C', 'doing'), await add('D')]
    expect(await store.indent(b)).toBe(false) // A is above it, but in another column
    expect(await store.indent(c)).toBe(true)
    expect(await store.indent(d)).toBe(true)
    expect(await view()).toBe('A[C] B[D]')
    await store.moveToGroup(b, 'stage', 'doing', 'keep')
    await store.outdent(d) // was added in the first column, its task has moved on
    expect(await db.tasks.get(d)).toMatchObject({ parentId: null, attrs: { price: 1, stage: 'doing' } })
    expect((await db.tasks.get(a))!.parentId).toBe(null)
  })
})

describe('done, delete and stars', () => {
  it('records who checked a task off and when, and clears it again', async () => {
    const t = await store.add('l1', { title: 'A' })
    await store.setDone(t.id, true)
    expect((await store.tasksOf('l1'))[0]).toMatchObject({ done: true, doneBy: 'me', doneAt: '2026-11-24T12:00:00.000Z' })
    await store.setDone(t.id, false)
    const back = (await store.tasksOf('l1'))[0]
    expect(back.done).toBe(false)
    expect(back).not.toHaveProperty('doneBy')
    expect(back).not.toHaveProperty('doneAt')
  })

  it('deletes a task together with its subtasks, keeping a tombstone', async () => {
    const a = await store.add('l1', { title: 'A' }, { at: 'bottom' })
    await store.add('l1', { title: 'A1', parentId: a.id })
    await store.add('l1', { title: 'B' }, { at: 'bottom' })
    await store.remove(a.id)
    expect(await view()).toBe('B')
    expect(await db.tasks.get(a.id)).toMatchObject({ deleted: true })
  })

  it('deletes all done tasks of a list, including done subtasks of open tasks', async () => {
    const a = await store.add('l1', { title: 'A' }, { at: 'bottom' })
    const a1 = await store.add('l1', { title: 'A1', parentId: a.id })
    await store.add('l1', { title: 'A2', parentId: a.id }, { at: 'bottom' })
    const b = await store.add('l1', { title: 'B' }, { at: 'bottom' })
    await store.add('l1', { title: 'B1', parentId: b.id })
    const other = await store.add('l2', { title: 'Other' })
    await Promise.all([store.setDone(a1.id, true), store.setDone(b.id, true), store.setDone(other.id, true)])
    expect(await store.removeDone('l1')).toHaveLength(3)
    expect(await view()).toBe('A[A2]')
    expect(await store.tasksOf('l2')).toHaveLength(1)
  })

  it('keeps stars per user', async () => {
    const t = await store.add('l1', { title: 'A' })
    const anna = createTaskStore(db, { userId: 'anna' })
    await store.setStar(t.id, true)
    expect(await store.starredIds()).toEqual([t.id])
    expect(await anna.starredIds()).toEqual([])
    await store.setStar(t.id, false)
    expect(await store.starredIds()).toEqual([])
  })
})

describe('consistency', () => {
  it('leaves out stars of deleted tasks and of tasks in deleted lists', async () => {
    await db.lists.add({ id: 'l1', name: 'L1', listType: 'todo', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null })
    await db.lists.add({ id: 'l2', name: 'L2', listType: 'todo', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null })
    const a = await store.add('l1', { title: 'A' })
    const b = await store.add('l1', { title: 'B' })
    const c = await store.add('l2', { title: 'C' })
    for (const t of [a, b, c]) await store.setStar(t.id, true)
    await store.remove(a.id)
    await db.lists.update('l2', { deleted: true })
    expect(await store.starredIds()).toEqual([b.id])
  })

  it('refuses a subtask under a subtask or under a task of another list', async () => {
    const a = await store.add('l1', { title: 'A' })
    const a1 = await store.add('l1', { title: 'A1', parentId: a.id })
    await expect(store.add('l1', { title: 'deep', parentId: a1.id })).rejects.toThrow()
    await expect(store.add('l2', { title: 'elsewhere', parentId: a.id })).rejects.toThrow()
    expect(await view()).toBe('A[A1]')
  })
})

describe('editing', () => {
  it('changes details, keeps the place in the list and clears fields set to undefined', async () => {
    const a = await store.add('l1', { title: 'A', dueDate: '2026-12-01', dueTime: '09:00' })
    await store.add('l1', { title: 'B' }, { at: 'bottom' })
    await store.update(a.id, { title: 'A2', note: 'n', icon: 'milk', dueTime: undefined })
    const [task] = (await store.tasksOf('l1')).filter((t) => t.id === a.id)
    expect(task).toMatchObject({ title: 'A2', note: 'n', icon: 'milk', dueDate: '2026-12-01' })
    expect('dueTime' in task).toBe(false)
    expect(await view()).toBe('A2 B')
  })
})

describe('moving with the keyboard', () => {
  it('moves a task one place up or down among the open tasks, skipping done ones', async () => {
    for (const title of ['A', 'B', 'C', 'D']) await store.add('l1', { title }, { at: 'bottom' })
    const ids = Object.fromEntries((await store.tasksOf('l1')).map((t) => [t.title, t.id]))
    await store.setDone(ids.B, true)
    expect(await store.move(ids.C, 'up')).toBe(true)
    expect(await view()).toBe('C A D | B')
    expect(await store.move(ids.C, 'up')).toBe(false)
    expect(await store.move(ids.A, 'down')).toBe(true)
    expect(await view()).toBe('C D A | B')
  })

  it('moves only among the tasks of the same group', async () => {
    await db.lists.put({ id: 'l1', name: 'Shop', listType: 'shopping', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null })
    const add = (title: string, category?: string) => store.add('l1', { title, attrs: { category } }, { at: 'bottom' })
    await add('Milk', 'Milch & Käse')
    await add('Beer', 'Getränke')
    const cheese = await add('Cheese', 'Milch & Käse')
    expect(await store.move(cheese.id, 'up')).toBe(true) // past Milk, not just past Beer
    const order = (await store.tasksOf('l1')).sort((a, b) => (a.position < b.position ? -1 : 1)).map((t) => t.title)
    expect(order.indexOf('Cheese')).toBeLessThan(order.indexOf('Milk'))
    expect(await store.move(cheese.id, 'up')).toBe(false)
  })

  it('moves subtasks only within their task', async () => {
    const p = await store.add('l1', { title: 'P' })
    const x = await store.add('l1', { title: 'x', parentId: p.id }, { at: 'bottom' })
    await store.add('l1', { title: 'y', parentId: p.id }, { at: 'bottom' })
    expect(await store.move(x.id, 'down')).toBe(true)
    expect(await view()).toBe('P[y,x]')
    expect(await store.move(x.id, 'down')).toBe(false)
  })
})

describe('undo', () => {
  it('brings back exactly what a delete removed, not subtasks deleted before', async () => {
    const a = await store.add('l1', { title: 'A' })
    const old = await store.add('l1', { title: 'old', parentId: a.id })
    await store.add('l1', { title: 'A1', parentId: a.id }, { at: 'bottom' })
    await store.remove(old.id)
    const removed = await store.remove(a.id)
    expect(removed).toHaveLength(2)
    await store.restore(removed)
    expect(await view()).toBe('A[A1]')
  })

  it('brings back tasks removed with "delete done"', async () => {
    const a = await store.add('l1', { title: 'A' })
    await store.setDone(a.id, true)
    await store.restore(await store.removeDone('l1'))
    expect(await view()).toBe('| A')
  })
})

describe('deleting done tasks automatically', () => {
  it('deletes tasks done longer ago than the given weeks, with their subtasks', async () => {
    let clock = '2026-11-01T12:00:00.000Z'
    const timed = createTaskStore(db, { userId: 'me', now: () => clock })
    const old = await timed.add('l1', { title: 'old' })
    await timed.add('l1', { title: 'old sub', parentId: old.id })
    await timed.setDone(old.id, true)
    clock = '2026-11-20T12:00:00.000Z'
    const recent = await timed.add('l1', { title: 'recent' })
    await timed.setDone(recent.id, true)
    await timed.add('l1', { title: 'open' })

    clock = '2026-11-24T12:00:00.000Z'
    expect(await timed.purgeDone('l1', 2)).toHaveLength(2)
    expect(await view()).toBe('open | recent')

    // The task stands for its subtask, comes back open and is not deleted again.
    expect((await timed.deletedOf('l1')).map((t) => t.title)).toEqual(['old'])
    await timed.restoreDeleted(old.id)
    expect(await timed.deletedOf('l1')).toEqual([])
    expect(await timed.purgeDone('l1', 2)).toEqual([])
    expect(await view()).toBe('open old[old sub] | recent')
  })
})

describe('created by', () => {
  it('records who created a task and when', async () => {
    const t = await store.add('l1', { title: 'New' })
    expect(await db.tasks.get(t.id)).toMatchObject({ createdBy: 'me', createdAt: '2026-11-24T12:00:00.000Z' })
  })
})

describe('the due date is the reminder', () => {
  const at = (day: number, hour: number, minute = 0) => new Date(2026, 10, day, hour, minute).getTime()
  const times = async (s = store) => (await s.reminders()).map((r) => r.remindAt)

  it('rings at the due time, 9:00 without one, follows a change and ends with the date', async () => {
    const t = await store.add('l1', { title: 'A', dueDate: '2026-11-26', dueTime: '16:30' })
    expect(await times()).toEqual([at(26, 16, 30)])
    await store.update(t.id, { dueTime: undefined })
    expect(await times()).toEqual([at(26, 9)])
    await store.update(t.id, { dueDate: '2026-11-27' })
    expect(await times()).toEqual([at(27, 9)])
    await store.update(t.id, { dueDate: undefined })
    expect(await times()).toEqual([])
  })

  it('leaves a reminder with another time alone until the date changes', async () => {
    const t = await store.add('l1', { title: 'A', dueDate: '2026-11-26' })
    await store.setReminder(t.id, 5000)
    await store.update(t.id, { title: 'B' })
    expect(await times()).toEqual([5000])
  })

  it('reminds the member it is assigned to instead', async () => {
    const other = createTaskStore(db, { userId: 'other', now: () => '2026-11-24T12:00:00.000Z' })
    const t = await store.add('l1', { title: 'A', dueDate: '2026-11-26' })
    const before = (await db.tasks.get(t.id))!
    await store.update(t.id, { attrs: { assignee: 'other' } })
    expect(await times()).toEqual([])
    await other.followDue([before])
    expect(await times(other)).toEqual([at(26, 9)])
  })

  it('follows a date someone else changed, but not when the own reminder has another time', async () => {
    const [a, b] = [await store.add('l1', { title: 'A', dueDate: '2026-11-26' }), await store.add('l1', { title: 'B', dueDate: '2026-11-26' })]
    await store.setReminder(b.id, 5000)
    const before = (await db.tasks.bulkGet([a.id, b.id])).map((t) => t!)
    await db.tasks.where('listId').equals('l1').modify({ dueDate: '2026-11-28' })
    await store.followDue(before)
    expect((await times()).sort()).toEqual([at(28, 9), 5000].sort())
  })

  it('takes up dates that came from elsewhere: own, open, still to come, never turned off', async () => {
    const row = (id: string, extra: object) => ({ id, listId: 'l1', parentId: null, title: id, done: false, position: id, attrs: {}, createdBy: 'me', dueDate: '2026-11-26', ...extra })
    await db.tasks.bulkAdd([row('a', {}), row('b', { createdBy: 'other' }), row('c', { done: true }), row('d', { dueDate: '2026-11-23' }), row('e', {}), row('f', { createdBy: 'other', attrs: { assignee: 'me' } })])
    await store.setReminder('e', null)
    await store.remindDue()
    expect((await store.reminders()).map((r) => r.taskId).sort()).toEqual(['a', 'f'])
  })
})

describe('recurring tasks', () => {
  it('a tick moves the due date and the reminder, keeps the task open and undo puts it back', async () => {
    const t = await store.add('l1', { title: 'Water plants', dueDate: '2026-11-26', dueTime: '08:00' })
    await store.update(t.id, { rrule: 'FREQ=WEEKLY' })
    const at = new Date(2026, 10, 26, 7, 30).getTime()
    await store.setReminder(t.id, at)

    const undo = await store.setDone(t.id, true)
    expect(await db.tasks.get(t.id)).toMatchObject({ done: false, dueDate: '2026-12-03', dueTime: '08:00', lastDoneAt: '2026-11-24T12:00:00.000Z', lastDoneBy: 'me' })
    expect((await store.reminders())[0].remindAt).toBe(new Date(2026, 11, 3, 7, 30).getTime())

    await undo!()
    const back = await db.tasks.get(t.id)
    expect(back).toMatchObject({ dueDate: '2026-11-26', done: false })
    expect(back!.lastDoneAt).toBeUndefined()
    expect((await store.reminders())[0].remindAt).toBe(at)
  })

  it('works without a reminder and without a due date, and a plain task still finishes', async () => {
    const r = await store.add('l1', { title: 'Run' })
    await store.update(r.id, { rrule: 'FREQ=DAILY' })
    await store.setDone(r.id, true)
    expect((await db.tasks.get(r.id))!.done).toBe(false)
    expect((await db.tasks.get(r.id))!.dueDate).toBe('2026-11-25')

    const p = await store.add('l1', { title: 'Plain' })
    expect(await store.setDone(p.id, true)).toBeNull()
    expect((await db.tasks.get(p.id))!.done).toBe(true)
  })

  it('reminders are per user and off when cleared', async () => {
    const t = await store.add('l1', { title: 'A' })
    await store.setReminder(t.id, 1000)
    await createTaskStore(db, { userId: 'other' }).setReminder(t.id, 2000)
    expect((await store.reminders()).map((r) => r.remindAt)).toEqual([1000])
    await store.setReminder(t.id, null)
    expect(await store.reminders()).toEqual([])
  })
})

describe('reset', () => {
  it('unchecks every done task and undo ticks them again; nothing is deleted', async () => {
    const a = await store.add('l1', { title: 'A' })
    await store.add('l1', { title: 'B' })
    await store.setDone(a.id, true)
    const undo = await store.uncheckAll('l1')
    expect(await view()).toBe('B A')
    expect((await db.tasks.get(a.id))?.doneAt).toBeUndefined()
    await undo!()
    expect(await view()).toBe('B | A')
    expect((await db.tasks.get(a.id))?.doneAt).toBe('2026-11-24T12:00:00.000Z')
    expect(await store.uncheckAll('empty')).toBeNull()
  })

  async function routine(role: 'owner' | 'viewer', lastResetAt?: number) {
    await db.lists.add({ id: 'l1', name: 'R', listType: 'routine', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null, lastResetAt })
    await db.listMembers.put({ listId: 'l1', userId: 'me', role, sortKey: 'a', groupId: null, pinned: false, archived: false, viewSort: 'own' })
    const yesterday = createTaskStore(db, { userId: 'me', now: () => '2026-11-23T08:00:00' })
    const old = await yesterday.add('l1', { title: 'old' })
    await yesterday.setDone(old.id, true)
    const fresh = await store.add('l1', { title: 'fresh' })
    await store.setDone(fresh.id, true) // ticked today at 12:00Z, after the period began
  }

  it('resets tasks ticked before today once, stamps lastResetAt and keeps today\'s ticks', async () => {
    await routine('owner')
    await store.resetIfDue('l1', 'daily')
    expect(await view()).toBe('old | fresh')
    expect((await db.lists.get('l1'))?.lastResetAt).toBe(Date.parse('2026-11-24T12:00:00.000Z'))
    await store.setDone((await db.tasks.toArray()).find((t) => t.title === 'old')!.id, true)
    await store.resetIfDue('l1', 'daily') // already reset today: a second device must not do it again
    expect(await view()).toBe('| fresh old')
  })

  it('does nothing for viewers or when off', async () => {
    await routine('viewer')
    await store.resetIfDue('l1', 'daily')
    expect((await db.lists.get('l1'))?.lastResetAt).toBeUndefined()
    await db.listMembers.update(['l1', 'me'], { role: 'owner' })
    await store.resetIfDue('l1', 'off')
    expect((await db.lists.get('l1'))?.lastResetAt).toBeUndefined()
  })
})
