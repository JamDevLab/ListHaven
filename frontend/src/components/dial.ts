// The clock face of the time dialog: 24 hours on two rings (0 to 11 outside, 12 to 23 inside), 60 minutes on one.
export type DialPart = 'hour' | 'minute'

/** The inner ring, as a share of the radius. */
export const INNER = 0.56
const OUTER = 0.84

export const DIAL_HOURS = Array.from({ length: 24 }, (_, hour) => hour)
export const DIAL_MINUTES = Array.from({ length: 12 }, (_, i) => i * 5)

const isInner = (part: DialPart, value: number) => part === 'hour' && value >= 12

/** Where a number sits: from the center, in shares of the radius (y grows downwards). */
export function dialPosition(part: DialPart, value: number): { x: number; y: number } {
  const turn = (part === 'hour' ? value % 12 : value / 5) / 12
  const radius = isInner(part, value) ? INNER : OUTER
  return { x: Math.sin(turn * 2 * Math.PI) * radius, y: -Math.cos(turn * 2 * Math.PI) * radius }
}

/** The number under a point; minutes in steps of `step`. */
export function dialValue(part: DialPart, x: number, y: number, step = 1): number {
  const turn = (Math.atan2(x, -y) / (2 * Math.PI) + 1) % 1
  if (part === 'minute') return (Math.round((turn * 60) / step) * step) % 60
  const hour = Math.round(turn * 12) % 12
  const inner = Math.hypot(x, y) < (INNER + OUTER) / 2
  return inner ? hour + 12 : hour
}
