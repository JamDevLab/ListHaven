import { describe, expect, it } from 'vitest'
import { dueLabel } from './format'

const now = new Date(2026, 10, 24, 12, 0)

describe('dueLabel', () => {
  it('marks today, tomorrow and overdue', () => {
    expect(dueLabel('2026-11-24', undefined, now, 'en')).toEqual({ text: 'Today', state: 'today' })
    expect(dueLabel('2026-11-25', '09:00', now, 'en')).toEqual({ text: 'Tomorrow, 09:00', state: 'later' })
    expect(dueLabel('2026-11-20', undefined, now, 'en').state).toBe('overdue')
  })
  it('uses weekday within a week and a date beyond', () => {
    expect(dueLabel('2026-11-27', undefined, now, 'en').text).toBe('Fri')
    expect(dueLabel('2026-12-30', undefined, now, 'en').text).toBe('Dec 30')
  })
})
