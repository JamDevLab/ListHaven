import { expect, it } from 'vitest'
import { DIAL_HOURS, dialPosition, dialValue } from './dial'

it('finds every hour and minute at the place where it is drawn', () => {
  for (const hour of DIAL_HOURS) {
    const { x, y } = dialPosition('hour', hour)
    expect(dialValue('hour', x, y)).toBe(hour)
  }
  for (let minute = 0; minute < 60; minute++) {
    const { x, y } = dialPosition('minute', minute)
    expect(dialValue('minute', x, y)).toBe(minute)
  }
})

it('has 0 at the top outside, 12 inside and 3 to the right', () => {
  expect(dialValue('hour', 0, -0.9)).toBe(0)
  expect(dialValue('hour', 0, -0.4)).toBe(12)
  expect(dialValue('hour', 0.9, 0)).toBe(3)
  expect(dialValue('hour', 0.4, 0)).toBe(15)
})

it('a tap lands on five minutes, also just before the full hour', () => {
  expect(dialValue('minute', 0.86, 0.05, 5)).toBe(15)
  expect(dialValue('minute', -0.03, -0.86, 5)).toBe(0)
})
