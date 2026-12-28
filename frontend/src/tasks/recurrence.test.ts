import { describe, expect, it } from 'vitest'
import { formatRepeat, nextDue, parseRepeat } from './recurrence'

const T = '2026-11-26'

describe('nextDue', () => {
  it('daily, with interval', () => {
    expect(nextDue('FREQ=DAILY', '2026-12-31')?.due).toBe('2027-01-01')
    expect(nextDue('FREQ=DAILY;INTERVAL=3', '2026-11-26')?.due).toBe('2026-11-29')
  })

  it('weekly on the same weekday, with interval', () => {
    expect(nextDue('FREQ=WEEKLY', '2026-11-26')?.due).toBe('2026-12-03') // Thursday
    expect(nextDue('FREQ=WEEKLY;INTERVAL=2', '2026-11-26')?.due).toBe('2026-12-10')
  })

  it('weekly on several weekdays', () => {
    expect(nextDue('FREQ=WEEKLY;BYDAY=MO,TH', '2026-11-26')?.due).toBe('2026-11-30') // Thu -> Mon
    expect(nextDue('FREQ=WEEKLY;BYDAY=MO,TH', '2026-11-30')?.due).toBe('2026-12-03') // Mon -> Thu
    expect(nextDue('FREQ=WEEKLY;BYDAY=SU,MO', '2026-11-29')?.due).toBe('2026-11-30') // Sun -> next day, still strictly after
  })

  it('weekly with interval skips the weeks in between', () => {
    expect(nextDue('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH', '2026-11-26')?.due).toBe('2026-12-07') // Thu, then Mon two weeks on
    expect(nextDue('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH', '2026-11-23')?.due).toBe('2026-11-26') // Mon -> Thu same week
  })

  it('monthly: goes back to the 31st after a shorter month', () => {
    const run = (rrule: string, due: string, times: number) => {
      const dates: string[] = []
      for (let i = 0; i < times; i++) {
        const next = nextDue(rrule, due)!
        dates.push(next.due)
        ;({ due, rrule } = next)
      }
      return { dates, rrule }
    }
    expect(run('FREQ=MONTHLY', '2027-01-31', 4)).toEqual({
      dates: ['2027-02-28', '2027-03-31', '2027-04-30', '2027-05-31'],
      rrule: 'FREQ=MONTHLY',
    })
    expect(run('FREQ=MONTHLY;COUNT=5', '2027-01-30', 1).rrule).toBe('FREQ=MONTHLY;COUNT=4;BYMONTHDAY=28,29,30;BYSETPOS=-1')
    expect(run('FREQ=YEARLY', '2028-02-29', 4).dates).toEqual(['2029-02-28', '2030-02-28', '2031-02-28', '2032-02-29'])
    // A date set by hand in between counts.
    expect(nextDue(run('FREQ=MONTHLY', '2027-01-31', 1).rrule, '2027-02-15')).toEqual({ due: '2027-03-15', rrule: 'FREQ=MONTHLY' })
    // A rule a CalDAV app wrote is kept.
    expect(run('FREQ=MONTHLY;BYMONTHDAY=-1', '2027-01-31', 2)).toEqual({ dates: ['2027-02-28', '2027-03-31'], rrule: 'FREQ=MONTHLY;BYMONTHDAY=-1' })
  })

  it('monthly: same day, last day of a shorter month', () => {
    expect(nextDue('FREQ=MONTHLY', '2026-11-15')?.due).toBe('2026-12-15')
    expect(nextDue('FREQ=MONTHLY', '2026-12-31')?.due).toBe('2027-01-31')
    expect(nextDue('FREQ=MONTHLY', '2027-01-31')?.due).toBe('2027-02-28')
    expect(nextDue('FREQ=MONTHLY', '2028-01-31')?.due).toBe('2028-02-29')
    expect(nextDue('FREQ=MONTHLY;INTERVAL=3', '2026-11-30')?.due).toBe('2027-02-28')
  })

  it('yearly, including Feb 29', () => {
    expect(nextDue('FREQ=YEARLY', '2026-11-26')?.due).toBe('2027-11-26')
    expect(nextDue('FREQ=YEARLY', '2028-02-29')?.due).toBe('2029-02-28')
    expect(nextDue('FREQ=YEARLY;INTERVAL=4', '2028-02-29')?.due).toBe('2032-02-29')
  })

  it('counts after today when the task has no due date', () => {
    expect(nextDue('FREQ=DAILY', undefined, T)?.due).toBe('2026-11-27')
    expect(nextDue('FREQ=WEEKLY;BYDAY=TH', undefined, T)?.due).toBe('2026-12-03')
  })

  it('is null for rules the presets do not know', () => {
    expect(nextDue('FREQ=HOURLY', T)).toBeNull()
    expect(nextDue('nonsense', T)).toBeNull()
  })
})

describe('rules with an end', () => {
  it('UNTIL: the last date still counts, then the task is done', () => {
    expect(nextDue('FREQ=DAILY;UNTIL=20261127', '2026-11-26')).toEqual({ due: '2026-11-27', rrule: 'FREQ=DAILY;UNTIL=20261127' })
    expect(nextDue('FREQ=DAILY;UNTIL=20261127T225959Z', '2026-11-27')).toBeNull()
  })

  it('COUNT goes down with every tick', () => {
    expect(nextDue('FREQ=WEEKLY;COUNT=2', '2026-11-26')).toEqual({ due: '2026-12-03', rrule: 'FREQ=WEEKLY;COUNT=1' })
    expect(nextDue('FREQ=WEEKLY;COUNT=1', '2026-12-03')).toBeNull()
  })

  it('refuses intervals beyond the calendar', () => {
    expect(nextDue('FREQ=WEEKLY;INTERVAL=1000000', T)).toBeNull()
    expect(nextDue('FREQ=YEARLY;INTERVAL=999', T)?.due).toBe('3025-11-26')
  })
})

describe('repeat presets', () => {
  it('keep the end when the user changes the rest', () => {
    expect(formatRepeat({ ...parseRepeat('FREQ=DAILY;UNTIL=20261127')!, interval: 2 })).toBe('FREQ=DAILY;INTERVAL=2;UNTIL=20261127')
    expect(formatRepeat({ ...parseRepeat('FREQ=DAILY;COUNT=3')!, interval: 2 })).toBe('FREQ=DAILY;INTERVAL=2;COUNT=3')
  })

  it('round-trip through the rrule string', () => {
    expect(formatRepeat({ freq: 'WEEKLY', interval: 2, days: [4, 1] })).toBe('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH')
    expect(parseRepeat('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH')).toEqual({ freq: 'WEEKLY', interval: 2, days: [1, 4] })
    expect(formatRepeat({ freq: 'DAILY', interval: 1, days: [] })).toBe('FREQ=DAILY')
    expect(parseRepeat('FREQ=MONTHLY;INTERVAL=0')).toBeNull()
  })
})
