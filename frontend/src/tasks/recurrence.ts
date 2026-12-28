// Recurrence: the UI presets as an iCalendar RRULE string (no DTSTART) and the next date after a tick.

export type Freq = 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY'

export interface Repeat {
  freq: Freq
  /** "every N" days / weeks / months / years. */
  interval: number
  /** Weekdays for WEEKLY, 0 = Sunday … 6 = Saturday; empty = the weekday of the due date. */
  days: number[]
  /** The wanted day of the month while a shorter month holds the task back (29 to 31). */
  monthDay?: number
  /** Last possible date (UNTIL) or how many times are left (COUNT). The app keeps what a CalDAV app set. */
  until?: string
  count?: number
}
/** Larger intervals would leave the calendar's range. */
export const MAX_INTERVAL = 999

const BYDAY = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA']
const FREQS: Freq[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']

/** `FREQ=WEEKLY;INTERVAL=2;BYDAY=MO,TH` → preset; `null` for anything the presets cannot express. */
export function parseRepeat(rrule: string | null | undefined): Repeat | null {
  if (!rrule) return null
  const parts = Object.fromEntries(rrule.split(';').map((p) => p.split('=') as [string, string]))
  const freq = parts.FREQ as Freq
  const interval = parts.INTERVAL === undefined ? 1 : Number(parts.INTERVAL)
  if (!FREQS.includes(freq) || !Number.isInteger(interval) || interval < 1 || interval > MAX_INTERVAL) return null
  const days = parts.BYDAY ? parts.BYDAY.split(',').map((d) => BYDAY.indexOf(d)) : []
  if (days.includes(-1)) return null
  // shortcut: only the date of an UNTIL in UTC counts, so it can end a day early or late; convert it if that matters.
  const until = /^(\d{4})(\d{2})(\d{2})/.exec(parts.UNTIL ?? '')?.slice(1).join('-')
  const count = Number(parts.COUNT) >= 1 ? Math.floor(Number(parts.COUNT)) : undefined
  // -1 is iCalendar for the last day.
  const monthDay = Math.max(...(parts.BYMONTHDAY ?? '').split(',').map((d) => (d === '-1' ? 31 : Number(d) || 0)))
  return { freq, interval, days: freq === 'WEEKLY' ? days : [], monthDay: monthDay > 28 && monthDay <= 31 ? monthDay : undefined, until, count }
}

/** "The 31st, or the last day of a shorter month" in iCalendar words, so CalDAV apps show the right dates. */
const shortMonths = (freq: Freq, day: number) => `${freq === 'YEARLY' ? ';BYMONTH=2' : ''};BYMONTHDAY=${[28, 29, 30, 31].filter((d) => d <= day).join(',')};BYSETPOS=-1`
const SHORT_MONTHS = /(;BYMONTH=2)?;BYMONTHDAY=28,29(,30)?(,31)?;BYSETPOS=-1/

export function formatRepeat({ freq, interval, days, monthDay, until, count }: Repeat): string {
  const byday = freq === 'WEEKLY' && days.length ? `;BYDAY=${[...days].sort((a, b) => a - b).map((d) => BYDAY[d]).join(',')}` : ''
  return `FREQ=${freq}${interval > 1 ? `;INTERVAL=${interval}` : ''}${byday}${monthDay && (freq === 'MONTHLY' || freq === 'YEARLY') ? shortMonths(freq, monthDay) : ''}${until ? `;UNTIL=${until.replaceAll('-', '')}` : ''}${count ? `;COUNT=${count}` : ''}`
}

const DAY = 864e5
const dayNumber = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / DAY
const fromDayNumber = (n: number) => new Date(n * DAY).toISOString().slice(0, 10)
/** Today's date in the device's time zone. */
export const localToday = (d = new Date()): string => {
  return fromDayNumber(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / DAY)
}

export const addDays = (date: string, days: number): string => fromDayNumber(dayNumber(date) + days)

/** Whole days from one `YYYY-MM-DD` to another. */
export const daysBetween = (from: string, to: string): number => dayNumber(to) - dayNumber(from)

/** Last day of the month `months` after the one of `date`. */
const lastDay = (date: string, months = 0) => new Date(Date.UTC(+date.slice(0, 4), +date.slice(5, 7) + months, 0)).getUTCDate()
/** The day of the month the rule means: `monthDay` counts only while the task sits on the end of a shorter month, so a date set by hand wins. */
const wantedDay = (r: Repeat, base: string) => (r.monthDay && +base.slice(8, 10) === lastDay(base) ? Math.max(r.monthDay, lastDay(base)) : +base.slice(8, 10))

/** Date `months` after `base`, on `day` or the last day of a shorter month. */
export const addMonths = (base: string, months: number, day: number): string =>
  fromDayNumber(Date.UTC(+base.slice(0, 4), +base.slice(5, 7) - 1 + months, Math.min(day, lastDay(base, months))) / DAY)

/** The first date of the rule strictly after `base`. */
function nextDate(r: Repeat, base: string): string {
  switch (r.freq) {
    case 'DAILY':
      return fromDayNumber(dayNumber(base) + r.interval)
    case 'MONTHLY':
      return addMonths(base, r.interval, wantedDay(r, base))
    case 'YEARLY':
      return addMonths(base, 12 * r.interval, wantedDay(r, base))
    case 'WEEKLY': {
      const start = dayNumber(base)
      const weekday = (n: number) => (new Date(n * DAY).getUTCDay() + 6) % 7 // 0 = Monday
      const days = (r.days.length ? r.days.map((d) => (d + 6) % 7) : [weekday(start)]).sort((a, b) => a - b)
      const monday = start - weekday(start)
      // Later in this week, else the first of these weekdays `interval` weeks on.
      const later = days.find((d) => d > weekday(start))
      return fromDayNumber(later === undefined ? monday + 7 * r.interval + days[0] : monday + later)
    }
  }
}

/**
 * Where a tick moves the task: the next due date after `dueDate` (after `today` when it has none) and the rule from
 * then on (COUNT goes down by one). `null` when the rule is unusable or this was its last time: the task is then done.
 */
export function nextDue(rrule: string, dueDate?: string, today = localToday()): { due: string; rrule: string } | null {
  const r = parseRepeat(rrule)
  if (!r || r.count === 1) return null
  const base = dueDate ?? today
  const due = nextDate(r, base)
  if (r.until && due > r.until) return null
  let next = rrule.replace(SHORT_MONTHS, '')
  // Moved to the end of a shorter month: remember the day, or it would stay on the 28th from now on.
  const day = wantedDay(r, base)
  if ((r.freq === 'MONTHLY' || r.freq === 'YEARLY') && day > +due.slice(8, 10) && !next.includes('BYMONTHDAY')) next += shortMonths(r.freq, day)
  return { due, rrule: r.count ? next.replace(/COUNT=\d+/, `COUNT=${r.count - 1}`) : next }
}
