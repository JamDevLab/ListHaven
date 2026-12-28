import { describe, expect, it } from 'vitest'
import { arrangeTasks, orderedOptions, type Arrangement } from './arrange'
import { board, media, routine, shopping, todo } from './builtin'
import type { Task } from '../tasks/task'

function task(id: string, position: string, extra: Partial<Task> = {}): Task {
  return { id, listId: 'l1', parentId: null, title: id, done: false, position, attrs: {}, ...extra }
}

/** Compact view of an arrangement: ids per section, subtasks in brackets. */
function ids(a: Arrangement) {
  const node = (x: { task: Task; subtasks: Task[] }) =>
    x.subtasks.length ? `${x.task.id}[${x.subtasks.map((s) => s.id).join(',')}]` : x.task.id
  return {
    sections: a.sections.map((s) => [s.group, ...s.tasks.map(node)]),
    done: a.done.map(node),
  }
}

describe('arrangeTasks', () => {
  it('keeps done tasks in place for a routine', () => {
    const tasks = [task('b', 'a2', { done: true, doneAt: '2026-11-20T10:00:00Z' }), task('a', 'a1'), task('c', 'a3')]
    expect(ids(arrangeTasks(tasks, routine))).toEqual({ sections: [[null, 'a', 'b', 'c']], done: [] })
  })

  it('orders open tasks by position and moves done tasks out, newest done first', () => {
    const tasks = [
      task('b', 'a2'),
      task('a', 'a1'),
      task('old', 'a0', { done: true, doneAt: '2026-11-01T10:00:00Z' }),
      task('new', 'a3', { done: true, doneAt: '2026-11-20T10:00:00Z' }),
    ]
    expect(ids(arrangeTasks(tasks, todo))).toEqual({ sections: [[null, 'a', 'b']], done: ['new', 'old'] })
  })

  it('compares positions as plain strings, not by locale', () => {
    // Fractional index keys: uppercase sorts before lowercase in code point order.
    const tasks = [task('lower', 'a0'), task('upper', 'Zz')]
    expect(ids(arrangeTasks(tasks, todo)).sections).toEqual([[null, 'upper', 'lower']])
  })

  it('breaks equal positions by id, so every device shows the same order', () => {
    // Two devices offline can generate the same key for the same spot.
    const tasks = [task('b-id', 'a1'), task('a-id', 'a1')]
    expect(ids(arrangeTasks(tasks, todo)).sections).toEqual([[null, 'a-id', 'b-id']])
  })

  it('puts subtasks under their task, done subtasks stay in place', () => {
    const tasks = [
      task('p', 'a1'),
      task('s2', 'a2', { parentId: 'p' }),
      task('s1', 'a1', { parentId: 'p', done: true }),
      task('q', 'a2'),
    ]
    expect(ids(arrangeTasks(tasks, todo)).sections).toEqual([[null, 'p[s1,s2]', 'q']])
  })

  it('leaves out deleted tasks and shows a subtask of a missing task as a task', () => {
    const tasks = [
      task('gone', 'a1', { deleted: true }),
      task('orphan', 'a2', { parentId: 'gone' }),
      task('x', 'a3', { deleted: true, parentId: 'orphan' }),
    ]
    expect(ids(arrangeTasks(tasks, todo)).sections).toEqual([[null, 'orphan']])
  })

  it('returns no sections for an empty list', () => {
    expect(arrangeTasks([], todo)).toEqual({ sections: [], done: [] })
  })
})

describe('category order', () => {
  const options = ['A', 'B', 'C', 'D']
  it('puts the ordered ones first and the rest after in their own order', () => {
    expect(orderedOptions(options, ['C', 'A'])).toEqual(['C', 'A', 'B', 'D'])
    expect(orderedOptions(options, ['X', 'D', 'D'])).toEqual(['D', 'A', 'B', 'C'])
    expect(orderedOptions(options)).toEqual(options)
  })
  it('orders the groups of a list', () => {
    const tasks = [
      task('veg', 'a0', { attrs: { category: 'Obst & Gemüse' } }),
      task('milk', 'a1', { attrs: { category: 'Milch & Käse' } }),
      task('misc', 'a2'),
    ]
    const groups = (order?: string[]) => arrangeTasks(tasks, shopping, { categoryOrder: order }).sections.map((s) => s.group)
    expect(groups()).toEqual(['Obst & Gemüse', 'Milch & Käse', null])
    expect(groups(['Milch & Käse'])).toEqual(['Milch & Käse', 'Obst & Gemüse', null])
  })
})

describe('arrangeTasks grouping', () => {
  it('can show one order instead of groups, but not on a board', () => {
    const tasks = [task('film', 'a1', { attrs: { kind: 'film' } }), task('series', 'a2', { attrs: { kind: 'series' } }), task('film2', 'a3', { attrs: { kind: 'film' } })]
    expect(ids(arrangeTasks(tasks, media, { grouped: false })).sections).toEqual([[null, 'film', 'series', 'film2']])
    expect(arrangeTasks([], media, { grouped: false }).sections).toEqual([])
    expect(arrangeTasks(tasks, board, { grouped: false })).toEqual(arrangeTasks(tasks, board))
  })
  it('groups by the list type field in option order, unknown or empty values last', () => {
    const tasks = [
      task('milk', 'a1', { attrs: { category: 'Milch & Käse' } }),
      task('apple', 'a2', { attrs: { category: 'Obst & Gemüse' } }),
      task('candles', 'a3', { attrs: { category: 'Deko' } }),
      task('cheese', 'a4', { attrs: { category: 'Milch & Käse' } }),
      task('xyz', 'a5'),
    ]
    expect(ids(arrangeTasks(tasks, shopping)).sections).toEqual([
      ['Obst & Gemüse', 'apple'],
      ['Milch & Käse', 'milk', 'cheese'],
      [null, 'candles', 'xyz'],
    ])
  })

  it('puts an item without a category where its name belongs, unless "none" was chosen', () => {
    const tasks = [
      task('1', 'a1', { title: 'Kartoffeln' }),
      task('2', 'a2', { title: 'TK-Erbsen' }),
      task('3', 'a3', { title: 'Kartoffeln', attrs: { category: '' } }),
      task('4', 'a4', { title: 'Kartoffeln', attrs: { category: 'Vorrat' } }),
      task('5', 'a5', { title: 'Xyz' }),
    ]
    expect(ids(arrangeTasks(tasks, shopping)).sections).toEqual([['Obst & Gemüse', '1'], ['Vorrat', '4'], ['Tiefkühl', '2'], [null, '3', '5']])
    expect(ids(arrangeTasks(tasks, todo)).sections).toHaveLength(1)
  })

  it('keeps empty columns of a board and puts tasks without one in the first', () => {
    expect(ids(arrangeTasks([], board)).sections).toEqual([['open'], ['doing']])
    const tasks = [task('a', 'a1'), task('b', 'a2', { attrs: { stage: 'doing' } }), task('c', 'a3', { attrs: { stage: 'doing' }, done: true })]
    expect(ids(arrangeTasks(tasks, board))).toEqual({ sections: [['open', 'a'], ['doing', 'b']], done: ['c'] })
  })

  it('does not group done tasks', () => {
    const tasks = [task('eggs', 'a1', { done: true, attrs: { category: 'Milch & Käse' } })]
    expect(ids(arrangeTasks(tasks, shopping))).toEqual({ sections: [], done: ['eggs'] })
  })
})

describe('arrangeTasks view sort', () => {
  it('sorts by due date, timed tasks before all-day tasks of the same day, undated last', () => {
    const tasks = [
      task('none', 'a0'),
      task('allday', 'a1', { dueDate: '2026-11-24' }),
      task('later', 'a2', { dueDate: '2026-11-30' }),
      task('evening', 'a3', { dueDate: '2026-11-24', dueTime: '18:00' }),
      task('morning', 'a4', { dueDate: '2026-11-24', dueTime: '08:00' }),
      task('sub2', 'a2', { parentId: 'allday', dueDate: '2026-11-01' }),
      task('sub1', 'a1', { parentId: 'allday', dueDate: '2026-11-29' }),
    ]
    expect(ids(arrangeTasks(tasks, todo, { sort: 'due' })).sections).toEqual([
      [null, 'morning', 'evening', 'allday[sub1,sub2]', 'later', 'none'],
    ])
  })

  it('sorts by title ignoring case and accents, ties by position', () => {
    const tasks = [task('zucker', 'a1'), task('Äpfel', 'a2'), task('birnen', 'a3', { title: 'Birnen' }), task('b2', 'a0', { title: 'birnen' })]
    expect(ids(arrangeTasks(tasks, todo, { sort: 'title' })).sections).toEqual([[null, 'Äpfel', 'b2', 'birnen', 'zucker']])
  })
})
