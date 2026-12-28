import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { LOCAL_USER, ListHavenDB } from '../db/db'
import { createListStore, type ListStore } from '../lists/listStore'
import { createTaskStore } from '../tasks/taskStore'
import { applyPage } from './apply'

const NOW = 1_700_000_000_000
let db: ListHavenDB
let lists: ListStore
let tasks: ReturnType<typeof createTaskStore>
let dbCount = 0

beforeEach(() => {
  db = new ListHavenDB(`outbox-${++dbCount}`, () => NOW)
  lists = createListStore(db, { userId: LOCAL_USER })
  tasks = createTaskStore(db, { userId: LOCAL_USER, now: () => '2026-01-01T10:00:00.000Z' })
})

/** The outbox as `entity/id field=value` lines in recorded order. */
const recorded = async () =>
  (await db.outbox.orderBy('seq').toArray()).map((e) => `${e.entity}/${e.id} ${e.field}=${JSON.stringify(e.value)}`)

describe('outbox middleware', () => {
  it('records nothing while signed out', async () => {
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    await tasks.add(list.id, { title: 'Milk' })
    expect(await db.outbox.count()).toBe(0)
  })

  it('records a new list, its member row and a task with all fields (add, put)', async () => {
    await db.recorder.enable('acct')
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    const task = await tasks.add(list.id, { title: 'Milk', attrs: { quantity: 2 } })
    expect(await recorded()).toEqual([
      `lists/${list.id} name="Home"`,
      `lists/${list.id} listType="todo"`,
      `lists/${list.id} extraFields=[]`,
      `lists/${list.id} addToTop=true`,
      `lists/${list.id} deleteDoneAfterWeeks=null`,
      `listMembers/${list.id}:acct sortKey="a0"`,
      `listMembers/${list.id}:acct groupId=null`,
      `listMembers/${list.id}:acct pinned=false`,
      `listMembers/${list.id}:acct archived=false`,
      `listMembers/${list.id}:acct viewSort="own"`,
      `tasks/${task.id} listId="${list.id}"`,
      `tasks/${task.id} parentId=null`,
      `tasks/${task.id} title="Milk"`,
      `tasks/${task.id} done=false`,
      `tasks/${task.id} createdBy="acct"`,
      `tasks/${task.id} createdAt="2026-01-01T10:00:00.000Z"`,
      `tasks/${task.id} position="a0"`,
      `tasks/${task.id} attrs.quantity=2`,
    ])
  })

  it('stamps rising HLCs with the device origin and saves the clock', async () => {
    await db.recorder.enable('acct')
    const list = await lists.create({ name: 'A', listType: 'todo' })
    await lists.rename(list.id, 'B')
    const origin = (await db.syncMeta.get('origin'))!.value as string
    const hlcs = (await db.outbox.orderBy('seq').toArray()).map((e) => e.hlc)
    expect(hlcs.slice(0, 2)).toEqual([`001700000000000:00001:${origin}`, `001700000000000:00002:${origin}`])
    expect(hlcs.at(-1)).toBe(`001700000000000:00011:${origin}`)
    expect((await db.syncMeta.get('hlc'))!.value).toBe(hlcs.at(-1))
  })

  it('records only the changed field of an update, and removed details as null', async () => {
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    const task = await tasks.add(list.id, { title: 'Milk', note: 'cold', attrs: { quantity: 2, unit: 'l' } })
    await db.recorder.enable('acct')
    await tasks.update(task.id, { title: 'Oat milk' })
    await tasks.update(task.id, { title: 'Oat milk' }) // same value: nothing to record
    await tasks.update(task.id, { note: undefined, attrs: { quantity: 3 } })
    expect(await recorded()).toEqual([
      `tasks/${task.id} title="Oat milk"`,
      `tasks/${task.id} note=null`,
      `tasks/${task.id} attrs.quantity=3`,
      `tasks/${task.id} attrs.unit=null`,
    ])
  })

  it('translates the local user to the account id (setDone, setStar)', async () => {
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    const task = await tasks.add(list.id, { title: 'Milk' })
    await db.recorder.enable('acct')
    await tasks.setDone(task.id, true)
    await tasks.setDone(task.id, false)
    await tasks.setStar(task.id, true)
    expect(await recorded()).toEqual([
      `tasks/${task.id} done=true`,
      `tasks/${task.id} doneAt="2026-01-01T10:00:00.000Z"`,
      `tasks/${task.id} doneBy="acct"`,
      `tasks/${task.id} done=false`,
      `tasks/${task.id} doneAt=null`,
      `tasks/${task.id} doneBy=null`,
      `taskStars/${task.id}:acct starredAt="2026-01-01T10:00:00.000Z"`,
      `taskStars/${task.id}:acct deleted=false`,
    ])
  })

  it('records bulkUpdate (remove, restore) and indent (update of two fields)', async () => {
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    const a = await tasks.add(list.id, { title: 'A' }, { at: 'bottom' })
    const b = await tasks.add(list.id, { title: 'B' }, { at: 'bottom' })
    await db.recorder.enable('acct')
    await tasks.indent(b.id)
    expect(await recorded()).toEqual([`tasks/${b.id} parentId="${a.id}"`, `tasks/${b.id} position="a0"`])
    await db.outbox.clear()
    const ids = await tasks.remove(a.id)
    await tasks.restore(ids)
    expect(await recorded()).toEqual([
      `tasks/${a.id} deleted=true`,
      `tasks/${b.id} deleted=true`,
      `tasks/${a.id} deleted=null`,
      `tasks/${b.id} deleted=null`,
    ])
  })

  it('enqueueAll turns every existing row into field changes', async () => {
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    await tasks.add(list.id, { title: 'Milk' })
    await db.recorder.enable('acct')
    await db.recorder.enqueueAll()
    expect(await db.outbox.count()).toBe(5 + 5 + 7)
    expect((await db.outbox.toArray()).map((e) => e.entity)).toContain('listMembers')
  })
})

describe('remote apply', () => {
  const origin = 'other-device'
  const change = (entity: string, id: string, field: string, value: unknown, n: number) => ({
    entity,
    id,
    field,
    value,
    hlc: `001700000000000:${String(n).padStart(5, '0')}:${origin}`,
  })

  it('records nothing for a remote apply while a concurrent local write is recorded', async () => {
    await db.recorder.enable('acct')
    const list = await lists.create({ name: 'Home', listType: 'todo' })
    const mine = await tasks.add(list.id, { title: 'Mine' })
    await db.outbox.clear()
    const page = {
      cursor: 1,
      changes: [
        change('tasks', 'remote-task', 'listId', list.id, 1),
        change('tasks', 'remote-task', 'title', 'Theirs', 2),
      ],
    }
    await Promise.all([applyPage(db, page, () => NOW), tasks.update(mine.id, { title: 'Mine, edited' })])
    expect((await db.tasks.get('remote-task'))?.title).toBe('Theirs')
    expect(await recorded()).toEqual([`tasks/${mine.id} title="Mine, edited"`])
  })

  it('rebuilds key fields, creates defaults and follows the null rule', async () => {
    await db.recorder.enable('acct')
    await applyPage(
      db,
      {
        cursor: 7,
        changes: [
          change('lists', 'l1', 'name', 'Shop', 1), // a task of a list the device does not have is removed
          change('tasks', 't1', 'listId', 'l1', 1),
          change('tasks', 't1', 'title', 'Milk', 2),
          change('tasks', 't1', 'note', 'cold', 3),
          change('tasks', 't1', 'note', null, 4),
          change('tasks', 't1', 'attrs.unit', 'l', 5),
          change('tasks', 't1', 'doneBy', 'acct', 6),
          change('listMembers', 'l1:acct', 'pinned', true, 7),
          change('listGroups', 'g1', 'name', 'Home', 8),
          change('taskStars', 't1:acct', 'starredAt', 'x', 9),
        ],
      },
      () => NOW,
    )
    expect(await db.tasks.get('t1')).toEqual({
      id: 't1',
      listId: 'l1',
      title: 'Milk',
      parentId: null,
      done: false,
      position: '',
      attrs: { unit: 'l' },
      doneBy: LOCAL_USER,
    })
    expect(await db.listMembers.get(['l1', LOCAL_USER])).toEqual({
      listId: 'l1',
      userId: LOCAL_USER,
      role: 'viewer',
      sortKey: '',
      groupId: null,
      pinned: true,
      archived: false,
      viewSort: 'own',
    })
    expect(await db.listGroups.get('g1')).toEqual({ id: 'g1', userId: LOCAL_USER, name: 'Home', sortKey: '', collapsed: false })
    expect(await db.taskStars.get(['t1', LOCAL_USER])).toEqual({ taskId: 't1', userId: LOCAL_USER, starredAt: 'x' })
    expect((await db.syncMeta.get('cursor'))!.value).toBe(7)
    expect(await db.outbox.count()).toBe(0)
  })
})
