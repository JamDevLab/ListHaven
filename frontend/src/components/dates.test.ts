import { expect, it } from 'vitest'
import { quickDates } from './dates'

it('picks the next Monday for next week', () => {
  expect(quickDates(new Date(2026, 10, 24)).nextWeek).toBe('2026-11-30') // Tuesday
  expect(quickDates(new Date(2026, 10, 29)).nextWeek).toBe('2026-11-30') // Sunday
  expect(quickDates(new Date(2026, 10, 30)).nextWeek).toBe('2026-12-07') // Monday
})

it('picks the next Saturday after tomorrow for next weekend', () => {
  expect(quickDates(new Date(2026, 10, 26)).nextWeekend).toBe('2026-11-28') // Thursday
  expect(quickDates(new Date(2026, 10, 27)).nextWeekend).toBe('2026-12-05') // Friday
  expect(quickDates(new Date(2026, 10, 28)).nextWeekend).toBe('2026-12-05') // Saturday
  expect(quickDates(new Date(2026, 10, 29)).nextWeekend).toBe('2026-12-05') // Sunday
})

it('rolls over month and year ends', () => {
  expect(quickDates(new Date(2026, 11, 31))).toEqual({ today: '2026-12-31', tomorrow: '2027-01-01', nextWeekend: '2027-01-02', nextWeek: '2027-01-04' })
})
