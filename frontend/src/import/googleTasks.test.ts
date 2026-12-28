import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { arrangeTasks } from '../listtypes/arrange'
import { todo } from '../listtypes/builtin'
import { createListStore } from '../lists/listStore'
import { createTaskStore } from '../tasks/taskStore'
import { parseGoogleTasks } from './googleTasks'
import { writePlan } from './plan'

// Invented data in the assumed Takeout shape.
const task = (id: string, extra: Record<string, unknown> = {}) => ({
  kind: 'tasks#task',
  id,
  title: id,
  status: 'needsAction',
  position: '00000000000000000000',
  updated: '2026-01-01T10:00:00.000Z',
  ...extra,
})
const takeout = (...lists: { title: string; items: unknown[] }[]) => ({
  kind: 'tasks#taskLists',
  items: lists.map((l, i) => ({ kind: 'tasks#tasks', id: `list${i}`, updated: '2026-01-01T10:00:00.000Z', ...l })),
})

describe('parseGoogleTasks', () => {
  it('maps title, notes, due date, done state and stars', () => {
    const plan = parseGoogleTasks(
      takeout({
        title: 'Haushalt',
        items: [
          task('a', { title: 'Fenster putzen', notes: 'innen und außen', due: '2026-05-01T00:00:00.000Z', starred: true }),
          task('b', { title: 'Müll', status: 'completed', completed: '2026-04-02T08:15:00.000Z' }),
        ],
      }),
    )
    expect(plan.lists).toEqual([
      {
        name: 'Haushalt',
        tasks: [
          { key: 'a', parentKey: null, title: 'Fenster putzen', note: 'innen und außen', dueDate: '2026-05-01', done: false, starred: true },
          { key: 'b', parentKey: null, title: 'Müll', done: true, doneAt: '2026-04-02T08:15:00.000Z', starred: false },
        ],
      },
    ])
    expect(plan.report).toMatchObject({ lists: 1, tasks: 2, skipped: 0 })
  })

  it('keeps Google order among siblings and puts subtasks under their parent', () => {
    const plan = parseGoogleTasks(
      takeout({
        title: 'L',
        items: [
          task('second', { position: '00000000000000000002' }),
          task('sub', { parent: 'first', position: '00000000000000000000' }),
          task('first', { position: '00000000000000000001' }),
        ],
      }),
    )
    expect(plan.lists[0].tasks.map((t) => [t.key, t.parentKey])).toEqual([
      ['first', null],
      ['sub', 'first'],
      ['second', null],
    ])
  })

  it('makes a subtask top-level when its parent is missing, deleted or itself a subtask', () => {
    const plan = parseGoogleTasks(
      takeout({
        title: 'L',
        items: [
          task('orphan', { parent: 'nowhere' }),
          task('gone', { deleted: true }),
          task('child-of-gone', { parent: 'gone' }),
          task('top'),
          task('mid', { parent: 'top' }),
          task('deep', { parent: 'mid' }),
        ],
      }),
    )
    const parents = Object.fromEntries(plan.lists[0].tasks.map((t) => [t.key, t.parentKey]))
    expect(parents).toEqual({ orphan: null, 'child-of-gone': null, top: null, mid: 'top', deep: null })
    expect(plan.report.skipped).toBe(1)
  })

  it('skips deleted and untitled tasks, keeps hidden ones', () => {
    const plan = parseGoogleTasks(
      takeout({ title: '', items: [task('x', { deleted: true }), task('y', { title: '  ' }), task('z', { hidden: true, status: 'completed' })] }),
    )
    expect(plan.lists[0].name).toBe('Google Tasks')
    expect(plan.lists[0].tasks.map((t) => t.key)).toEqual(['z'])
    expect(plan.report).toMatchObject({ tasks: 1, skipped: 2 })
  })

  it('counts fields it does not map, so a real export shows what is missing', () => {
    const plan = parseGoogleTasks(
      takeout({ title: 'L', items: [task('a', { links: [{ type: 'email' }], recurrence: 'x' }), task('b', { recurrence: 'y' })] }),
    )
    expect(plan.report.unmapped).toEqual({ links: 1, recurrence: 2 })
  })

  it('rejects files that are not a Google Tasks export', () => {
    expect(() => parseGoogleTasks({ hello: 'world' })).toThrow(/Google Tasks/)
    expect(() => parseGoogleTasks(null)).toThrow(/Google Tasks/)
  })
})

describe('writePlan', () => {
  it('creates the lists with their tasks, subtasks and stars', async () => {
    const db = new ListHavenDB('import-1')
    const plan = parseGoogleTasks(
      takeout(
        {
          title: 'Haushalt',
          items: [
            task('b', { title: 'Zweite', position: '2' }),
            task('a', { title: 'Erste', position: '1', starred: true, due: '2026-05-01T00:00:00.000Z' }),
            task('a1', { title: 'Unter', parent: 'a' }),
            task('c', { title: 'Erledigt', status: 'completed', completed: '2026-04-02T08:15:00.000Z' }),
          ],
        },
        { title: 'Arbeit', items: [task('w', { title: 'Bericht' })] },
      ),
    )
    await writePlan(db, plan, 'me')

    const lists = createListStore(db, { userId: 'me' })
    const tasks = createTaskStore(db, { userId: 'me' })
    const entries = await lists.all()
    expect(entries.map((e) => [e.list.name, e.list.listType, e.member.role])).toEqual([
      ['Haushalt', 'todo', 'owner'],
      ['Arbeit', 'todo', 'owner'],
    ])
    const haushalt = await tasks.tasksOf(entries[0].list.id)
    const view = arrangeTasks(haushalt, todo)
    expect(view.sections[0].tasks.map((n) => [n.task.title, n.subtasks.map((s) => s.title)])).toEqual([
      ['Erste', ['Unter']],
      ['Zweite', []],
    ])
    expect(view.done.map((n) => n.task)).toMatchObject([{ title: 'Erledigt', doneAt: '2026-04-02T08:15:00.000Z', doneBy: 'me' }])
    const erste = haushalt.find((t) => t.title === 'Erste')!
    expect(erste.dueDate).toBe('2026-05-01')
    expect(await tasks.starredIds()).toEqual([erste.id])
  })
})
