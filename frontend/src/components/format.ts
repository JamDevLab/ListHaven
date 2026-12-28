import { language, t } from '../i18n/i18n'
import { parseRepeat } from '../tasks/recurrence'

export interface DueLabel {
  text: string
  state: 'overdue' | 'today' | 'later'
}

const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
const dayNumber = (s: string) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10)) / 864e5

/** "Today", "Tomorrow", a weekday within a week, else a short date; `now` is injectable for tests. */
export function dueLabel(date: string, time?: string, now = new Date(), lang = language): DueLabel {
  const diff = dayNumber(date) - dayNumber(ymd(now))
  const day = new Date(dayNumber(date) * 864e5)
  const opts = { timeZone: 'UTC' } as const
  let text: string
  if (Math.abs(diff) <= 1) {
    text = new Intl.RelativeTimeFormat(lang, { numeric: 'auto' }).format(diff, 'day')
    text = text[0].toLocaleUpperCase(lang) + text.slice(1)
  } else if (diff > 1 && diff < 7) {
    text = new Intl.DateTimeFormat(lang, { ...opts, weekday: 'short' }).format(day)
  } else {
    const sameYear = day.getUTCFullYear() === now.getFullYear()
    text = new Intl.DateTimeFormat(lang, { ...opts, day: 'numeric', month: 'short', ...(sameYear ? {} : { year: 'numeric' }) }).format(day)
  }
  return { text: time ? `${text}, ${time}` : text, state: diff < 0 ? 'overdue' : diff === 0 ? 'today' : 'later' }
}

/** "Weekly", "Every 2 weeks · Ends on 3/28/2027", or nothing. */
export function repeatLabel(rrule?: string): string {
  const repeat = parseRepeat(rrule)
  if (!repeat) return ''
  const often = repeat.interval === 1 ? t(`repeat.${repeat.freq}`) : `${t('repeat.every')} ${repeat.interval} ${t(`repeat.unit.${repeat.freq}`)}`
  const end = repeat.until ? t('repeat.until', { date: new Date(`${repeat.until}T12:00`).toLocaleDateString(language) }) : repeat.count ? t('repeat.left', { n: repeat.count }) : ''
  return end ? `${often} · ${end}` : often
}

export const megabytes = (bytes: number) => (bytes / 1e6).toLocaleString(language, { style: 'unit', unit: 'megabyte', maximumFractionDigits: 1 })
