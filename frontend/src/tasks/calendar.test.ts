import { describe, expect, it } from 'vitest'
import { byDay, monthOf, weekOf } from './calendar'
import type { Task } from './task'

const task = (id: string, more: Partial<Task>): Task => ({ id, listId: 'l', parentId: null, title: id, done: false, position: 'a', attrs: {}, ...more })
const shown = (tasks: Task[], from: string, to: string, today = from) =>
  Object.fromEntries([...byDay(tasks, from, to, today)].map(([day, all]) => [day, all.map((e) => (e.later ? `(${e.task.id})` : e.task.id))]))

describe('days', () => {
  it('a week starts on Monday, also from a Sunday and over the new year', () => {
    expect(weekOf('2027-01-03')).toEqual(['2026-12-28', '2026-12-29', '2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02', '2027-01-03'])
    expect(weekOf('2026-12-28')[0]).toBe('2026-12-28')
  })
  it.each([
    ['2027-02-10', '2027-02-01', '2027-02-28', 28], // exactly four weeks
    ['2026-12-31', '2026-11-30', '2027-01-03', 35],
    ['2026-08-01', '2026-07-27', '2026-09-06', 42],
  ])('the month of %s goes from %s to %s', (day, first, last, n) => {
    const days = monthOf(day)
    expect([days[0], days.at(-1), days.length]).toEqual([first, last, n])
  })
})

describe('byDay', () => {
  it('sorts by time and leaves out done, deleted and undated tasks and other days', () => {
    const all = [task('any', { dueDate: '2027-01-05' }), task('late', { dueDate: '2027-01-05', dueTime: '18:00' }), task('early', { dueDate: '2027-01-05', dueTime: '08:00' }),
      task('done', { dueDate: '2027-01-05', done: true }), task('gone', { dueDate: '2027-01-05', deleted: true }), task('none', {}), task('after', { dueDate: '2027-01-12' })]
    expect(shown(all, '2027-01-04', '2027-01-10')).toEqual({ '2027-01-05': ['early', 'late', 'any'] })
  })
  it('shows the later dates of a repeating task, up to its last one', () => {
    expect(shown([task('r', { dueDate: '2027-01-04', rrule: 'FREQ=DAILY;INTERVAL=2;COUNT=3' })], '2027-01-04', '2027-01-31')).toEqual({ '2027-01-04': ['r'], '2027-01-06': ['(r)'], '2027-01-08': ['(r)'] })
    expect(shown([task('r', { dueDate: '2027-01-31', rrule: 'FREQ=MONTHLY' })], '2027-02-22', '2027-03-31')).toEqual({ '2027-02-28': ['(r)'], '2027-03-31': ['(r)'] })
  })
  it('an overdue repeating task has no dates between its due date and today', () => {
    expect(shown([task('r', { dueDate: '2027-01-04', rrule: 'FREQ=DAILY' })], '2027-01-04', '2027-01-10', '2027-01-09')).toEqual({ '2027-01-04': ['r'], '2027-01-09': ['(r)'], '2027-01-10': ['(r)'] })
  })
})
