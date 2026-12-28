// Module "reset": when done tasks of a routine list become open again.
import type { ListType } from './listTypes'

export type ResetEvery = 'daily' | 'weekly' | 'off'

/** The list's own period, else the type's; a type that is reset by hand has none. */
export const resetEveryOf = (list: { resetEvery?: ResetEvery } | undefined, type: ListType): ResetEvery =>
  list?.resetEvery ?? (type.reset === 'manual' ? 'off' : (type.reset ?? 'off'))

/** Start of the current day (weekly: the Monday of this week) in the device's time zone, in ms. */
export function periodStart(every: 'daily' | 'weekly', now: number): number {
  const d = new Date(now)
  // Built from calendar parts, not by subtracting 24 h, so a DST change cannot shift midnight.
  const back = every === 'weekly' ? (d.getDay() + 6) % 7 : 0
  return new Date(d.getFullYear(), d.getMonth(), d.getDate() - back).getTime()
}

/** Whether the last reset (ms, unset = never) lies before the current period. */
export const resetDue = (lastResetAt: number | undefined, every: ResetEvery, now: number): boolean =>
  every !== 'off' && (lastResetAt ?? 0) < periodStart(every, now)
