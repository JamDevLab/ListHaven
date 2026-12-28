import { describe, expect, it } from 'vitest'
import { periodStart, resetDue } from './reset'

const at = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime()

describe('resetDue', () => {
  it('daily: due when the last reset was before local midnight', () => {
    const now = at(2026, 11, 25, 7)
    expect(resetDue(at(2026, 11, 24, 23, 59), 'daily', now)).toBe(true)
    expect(resetDue(at(2026, 11, 25, 0, 0), 'daily', now)).toBe(false)
    expect(resetDue(at(2026, 11, 25, 6), 'daily', now)).toBe(false)
  })

  it('weekly: the week starts on Monday 00:00', () => {
    const wednesday = at(2026, 11, 25, 12) // 2026-11-25 is a Wednesday
    expect(periodStart('weekly', wednesday)).toBe(at(2026, 11, 23))
    expect(resetDue(at(2026, 11, 22, 23), 'weekly', wednesday)).toBe(true) // Sunday
    expect(resetDue(at(2026, 11, 23, 1), 'weekly', wednesday)).toBe(false)
    expect(periodStart('weekly', at(2026, 11, 22, 12))).toBe(at(2026, 11, 16)) // a Sunday belongs to the week before
  })

  it('never reset (unset) is due; off is never due', () => {
    expect(resetDue(undefined, 'daily', at(2026, 11, 25))).toBe(true)
    expect(resetDue(undefined, 'off', at(2026, 11, 25))).toBe(false)
  })

  it('keeps local midnight across a DST change', () => {
    // Last Sunday of March 2026 in Europe has 23 hours; local midnight is still the day's first moment.
    expect(periodStart('daily', at(2026, 3, 29, 15))).toBe(at(2026, 3, 29))
    expect(resetDue(at(2026, 3, 28, 23, 30), 'daily', at(2026, 3, 29, 0, 10))).toBe(true)
    expect(resetDue(at(2026, 3, 29, 0, 5), 'daily', at(2026, 3, 29, 23, 59))).toBe(false)
  })
})
