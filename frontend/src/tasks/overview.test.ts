import { describe, expect, it } from 'vitest'
import { groupByDue, searchTasks } from './overview'
import type { Task } from './task'

const task = (title: string, extra: Partial<Task> = {}): Task => ({ id: title, listId: 'l', parentId: null, title, done: false, position: 'a', attrs: {}, ...extra })
const names = (tasks: Task[]) => tasks.map((t) => t.title)

describe('searchTasks', () => {
  const all = [
    task('Call Müller', { done: true }),
    task('Letter', { note: 'to Mr. MÜLLER, urgent' }),
    task('Müller: pay invoice'),
    task('Müller old', { deleted: true }),
    task('Milk'),
  ]

  it('finds titles and notes without caring about case and accents, open titles first', () => {
    expect(names(searchTasks(all, 'muller'))).toEqual(['Müller: pay invoice', 'Letter', 'Call Müller'])
  })

  it('needs every word, in any order, and finds nothing for an empty query', () => {
    expect(names(searchTasks(all, 'urgent letter'))).toEqual(['Letter'])
    expect(searchTasks(all, '  ')).toEqual([])
  })
})

describe('groupByDue', () => {
  it('splits into overdue, today and the next 7 days, by time', () => {
    const g = groupByDue(
      [
        task('all day', { dueDate: '2026-12-31' }),
        task('9:00', { dueDate: '2026-12-31', dueTime: '09:00' }),
        task('yesterday', { dueDate: '2026-12-30' }),
        task('last year', { dueDate: '2025-12-31' }),
        task('day 7', { dueDate: '2027-01-07' }),
        task('day 8', { dueDate: '2027-01-08' }),
        task('tomorrow', { dueDate: '2027-01-01' }),
        task('ticked', { dueDate: '2026-12-31', done: true }),
        task('gone', { dueDate: '2026-12-31', deleted: true }),
        task('no date'),
      ],
      '2026-12-31',
    )
    expect({ overdue: names(g.overdue), today: names(g.today), next: names(g.next) }).toEqual({
      overdue: ['last year', 'yesterday'],
      today: ['9:00', 'all day'],
      next: ['tomorrow', 'day 7'],
    })
  })
})
