import { describe, expect, it } from 'vitest'
import type { Reminder } from '../db/db'
import type { Task } from './task'
import { DAYS_AHEAD, defaultRemindAt, fromTimestamp, isPast, lastRing, laterToday, MAX_SCHEDULED, notificationId, ringId, toTimestamp, upcomingReminders } from './reminders'

const task = (id: string, extra: Partial<Task> = {}): Task => ({ id, listId: 'l', parentId: null, title: id, done: false, position: 'a', attrs: {}, ...extra })
const rem = (taskId: string, remindAt?: number, extra: Partial<Reminder> = {}): Reminder => ({ taskId, userId: 'local', remindAt, ...extra })

describe('upcomingReminders', () => {
  const now = 1000
  it('plans open, alive tasks at their time, soonest first, then again on the following days', () => {
    const tasks = [task('a'), task('b', { done: true }), task('c', { deleted: true }), task('d'), task('e')]
    const reminders = [rem('a', 3000), rem('b', 2000), rem('c', 2000), rem('d', 500), rem('e', 2000), rem('x', 2000), rem('a', undefined)]
    const out = upcomingReminders(reminders, tasks, now)
    expect(out.slice(0, 3).map((u) => [u.taskId, u.at])).toEqual([['e', 2000], ['a', 3000], ['d', 500 + 864e5]]) // d rang before
    expect(out).toHaveLength(3 * DAYS_AHEAD)
  })

  it('skips cleared reminders', () => {
    expect(upcomingReminders([rem('a', 5000, { deleted: true })], [task('a')], now)).toEqual([])
  })

  it('an overdue task rings at the same time of day, also across a clock change', () => {
    const at = (day: string, time = '09:00') => toTimestamp(day, time)
    const [next, after] = upcomingReminders([rem('a', at('2026-10-01'))], [task('a')], at('2026-10-24', '12:00'))
    expect([next.at, after.at]).toEqual([at('2026-10-25'), at('2026-10-26')])
    expect(lastRing(at('2026-10-01'), at('2026-10-25', '08:59'))).toBe(at('2026-10-24'))
    expect(lastRing(at('2026-10-01'), at('2026-10-25'))).toBe(at('2026-10-25'))
    expect(lastRing(at('2026-10-01'), at('2026-09-30'))).toBeNull()
    expect(ringId('a', next.at)).not.toBe(ringId('a', after.at))
  })

  it('caps the list at the limit, keeping the nearest', () => {
    const tasks = Array.from({ length: 100 }, (_, i) => task(`t${i}`))
    const reminders = tasks.map((t, i) => rem(t.id, 2000 + (99 - i)))
    const out = upcomingReminders(reminders, tasks, now)
    expect(out).toHaveLength(MAX_SCHEDULED)
    expect(out[0].taskId).toBe('t99')
    expect(upcomingReminders(reminders, tasks, now, 3)).toHaveLength(3)
  })
})

describe('notificationId', () => {
  it('is a stable positive 31-bit integer that differs between tasks', () => {
    const id = notificationId('0b6e5c1a-2f4d-4e0e-9a54-5d8c4b1f7a10')
    expect(id).toBe(notificationId('0b6e5c1a-2f4d-4e0e-9a54-5d8c4b1f7a10'))
    expect(Number.isInteger(id) && id > 0 && id < 2 ** 31).toBe(true)
    expect(id).not.toBe(notificationId('0b6e5c1a-2f4d-4e0e-9a54-5d8c4b1f7a11'))
  })
})

describe('times', () => {
  it('offers one time later today, one to three hours away', () => {
    expect(laterToday(new Date(2026, 11, 1, 16, 5))).toBe('18:00')
    expect(laterToday(new Date(2026, 11, 1, 17))).toBe('18:00')
    expect(laterToday(new Date(2026, 11, 1, 17, 1))).toBe('20:00')
    expect(laterToday(new Date(2026, 11, 1, 6, 30))).toBe('08:00')
    expect(laterToday(new Date(2026, 11, 1, 21, 1))).toBeUndefined()
  })
  it('knows what is over: earlier days and times, but not today without a time', () => {
    const now = new Date(2026, 11, 1, 16, 5).getTime()
    expect(['16:05', '08:00', '16:06', undefined].map((at) => isPast('2026-12-01', at, now))).toEqual([true, true, false, false])
    expect([isPast('2026-11-30', '23:00', now), isPast('2026-11-30', undefined, now), isPast('2026-12-02', '08:00', now)]).toEqual([true, true, false])
  })
  it('defaults to the due date and time, 9:00 without a time, tomorrow 9:00 without a due date', () => {
    expect(fromTimestamp(defaultRemindAt({ dueDate: '2026-12-01', dueTime: '14:30' }))).toEqual({ date: '2026-12-01', time: '14:30' })
    expect(fromTimestamp(defaultRemindAt({ dueDate: '2026-12-01' }))).toEqual({ date: '2026-12-01', time: '09:00' })
    expect(fromTimestamp(defaultRemindAt({}, new Date(2026, 11, 31, 20)))).toEqual({ date: '2027-01-01', time: '09:00' })
  })
  it('round-trips local date and time', () => {
    expect(fromTimestamp(toTimestamp('2026-06-15', '12:30'))).toEqual({ date: '2026-06-15', time: '12:30' })
  })
})
