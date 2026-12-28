import { expect, it } from 'vitest'
import { readTaskJson } from './taskJson'
import type { Task } from './task'

const task: Task = { id: 't', listId: 'l', parentId: null, title: 'Skyr', done: false, position: 'a0', note: 'n', attrs: { quantity: 2 } }
const read = (changes: object) => readTaskJson(JSON.stringify({ ...task, ...changes }), task)

it('returns only what changed; a removed field is cleared', () => {
  expect(read({})).toEqual({ changes: {} })
  expect(read({ title: 'Quark', note: undefined, attrs: { quantity: 3, own: { a: 1 } } })).toEqual({ changes: { title: 'Quark', note: undefined, attrs: { quantity: 3, own: { a: 1 } } } })
})

it.each([
  [{ id: 'x' }, 'Field', 'id'],
  [{ done: true }, 'Field', 'done'],
  [{ nonsense: 1 }, 'Field', 'nonsense'],
  [{ title: undefined }, 'Value', 'title'],
  [{ title: ' ' }, 'Value', 'title'],
  [{ note: null }, 'Value', 'note'],
  [{ dueDate: '2026-02-30' }, 'Value', 'dueDate'],
  [{ dueTime: '10:00' }, 'Value', 'dueTime'], // no due date
  [{ dueDate: '2026-02-20', rrule: 'often' }, 'Value', 'rrule'],
  [{ attrs: [] }, 'Value', 'attrs'],
  [{ attrs: { quantity: 'two' } }, 'Value', 'attrs.quantity'],
  [{ attrs: { tags: [1] } }, 'Value', 'attrs.tags'],
  [{ attrs: { 'a.b': 1 } }, 'Value', 'attrs.a.b'],
])('refuses %j', (changes, error, field) => expect(read(changes)).toEqual({ error, field }))

it('names broken JSON', () => {
  expect(readTaskJson('{', task)).toMatchObject({ error: 'Json' })
  expect(readTaskJson('[]', task)).toMatchObject({ error: 'Json' })
})
