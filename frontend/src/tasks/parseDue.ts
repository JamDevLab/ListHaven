// Finds a date and a time in a typed title: "Zahnarzt morgen 16 Uhr", "call mum on Friday at 4pm". German and English at once.
import { addDays, localToday } from './recurrence'

export interface ParsedDue {
  /** The title without the found words. */
  title: string
  date: string
  time?: string
  /** What was found, as typed. */
  found: string
}

// \b only knows ASCII letters: "für" would end at the ü.
const START = String.raw`(?<![\p{L}\p{N}.:,-])`
const END = String.raw`(?![\p{L}\p{N}]|[.:,-]\p{N})`
const word = (source: string) => new RegExp(`${START}(?:${source})${END}`, 'iu')

const WEEKDAYS = [
  ['sonntag', 'sunday'],
  ['montag', 'monday'],
  ['dienstag', 'tuesday'],
  ['mittwoch', 'wednesday'],
  ['donnerstag', 'thursday'],
  ['freitag', 'friday'],
  ['samstag', 'sonnabend', 'saturday'],
]
const MONTHS = [
  ['januar', 'jan', 'january'],
  ['februar', 'feb', 'february'],
  ['märz', 'march'],
  ['april'],
  ['mai', 'may'],
  ['juni', 'june'],
  ['juli', 'july'],
  ['august', 'aug'],
  ['september', 'sept', 'sep'],
  ['oktober', 'okt', 'october', 'oct'],
  ['november', 'nov'],
  ['dezember', 'dez', 'december', 'dec'],
]
const DAY_PARTS: Record<string, string> = {
  früh: '08:00', morgen: '08:00', morning: '08:00', vormittag: '10:00', mittag: '12:00', noon: '12:00',
  nachmittag: '15:00', afternoon: '15:00', abend: '19:00', evening: '19:00', night: '19:00',
}
const parts = Object.keys(DAY_PARTS).join('|')
const names = (groups: string[][]) => groups.flat().sort((a, b) => b.length - a.length).join('|')
const indexOf = (groups: string[][], name: string) => groups.findIndex((g) => g.includes(name.toLowerCase()))

const pad = (n: number) => String(n).padStart(2, '0')
const clock = (hour: number, minute = 0) => (hour < 24 && minute < 60 ? `${pad(hour)}:${pad(minute)}` : undefined)

/** The day in this year, or in the next one when it is over; undefined for a day like February 30. */
function dayOf(day: number, month: number, year: number | undefined, today: string): string | undefined {
  const full = year === undefined ? +today.slice(0, 4) : year < 100 ? 2000 + year : year
  // A leap day can be up to eight years away.
  for (let y = full; y <= (year === undefined ? full + 8 : full); y++) {
    const d = new Date(y, month - 1, day)
    const date = localToday(d)
    if (d.getMonth() === month - 1 && d.getDate() === day && (year !== undefined || date >= today)) return date
  }
}

interface Found {
  date?: string
  time?: string
}
type Rule = [RegExp, (m: RegExpExecArray, now: Date) => Found | undefined]

const optionalPart = `(?:\\s*(${parts}))?`
const DATE_RULES: Rule[] = [
  [word(`(übermorgen|day after tomorrow|heute|today|morgen|tomorrow)${optionalPart}`), (m, now) => {
    const day = m[1].toLowerCase()
    const days = /über|after/.test(day) ? 2 : /morgen|tomorrow/.test(day) ? 1 : 0
    return { date: addDays(localToday(now), days), time: DAY_PARTS[m[2]?.toLowerCase()] }
  }],
  [word('tonight'), (_m, now) => ({ date: localToday(now), time: '19:00' })],
  [word(`(?:(?:am|on|next|diesen|this|nächste[nr]?|kommenden?)\\s+)?(${names(WEEKDAYS)})${optionalPart}`), (m, now) => {
    const days = (indexOf(WEEKDAYS, m[1]) - now.getDay() + 7) % 7 || 7
    return { date: addDays(localToday(now), days), time: DAY_PARTS[m[2]?.toLowerCase()] }
  }],
  [word('nächste woche|next week'), (_m, now) => ({ date: addDays(localToday(now), (8 - now.getDay()) % 7 || 7) })],
  [word('in\\s+(\\d{1,3}|einem|einer|a|one)\\s+(tag(?:en)?|days?|wochen?|weeks?)'), (m, now) => {
    const n = +m[1] || 1
    return { date: addDays(localToday(now), /^[ti]?tag|^day/i.test(m[2]) ? n : n * 7) }
  }],
  [word('in\\s+(\\d{1,3}|einer|an|one)\\s+(stunden?|std|hours?|minuten?|min|minutes?)'), (m, now) => {
    const at = new Date(now.getTime() + (+m[1] || 1) * (/^(stu|std|h)/i.test(m[2]) ? 36e5 : 6e4))
    return { date: localToday(at), time: clock(at.getHours(), at.getMinutes()) }
  }],
  [word('(?:(?:am|on)\\s+)?(20\\d\\d)-(\\d\\d)-(\\d\\d)'), (m, now) => ({ date: dayOf(+m[3], +m[2], +m[1], localToday(now)) })],
  // "5.1." or with a year: "1.5" alone is a number.
  [new RegExp(`${START}(?:(?:am|on)\\s+)?(\\d{1,2})\\.\\s?(\\d{1,2})\\.(20\\d\\d|\\d\\d)?(?![\\p{L}\\p{N}])`, 'iu'), (m, now) => ({ date: dayOf(+m[1], +m[2], m[3] ? +m[3] : undefined, localToday(now)) })],
  [word(`(?:(?:am|on)\\s+)?(\\d{1,2})(?:\\.|st|nd|rd|th)?\\s+(${names(MONTHS)})(?:\\s+(20\\d\\d))?`), (m, now) => ({ date: dayOf(+m[1], indexOf(MONTHS, m[2]) + 1, m[3] ? +m[3] : undefined, localToday(now)) })],
  [word(`(?:on\\s+)?(${names(MONTHS)})\\s+(\\d{1,2})(?:st|nd|rd|th)?`), (m, now) => ({ date: dayOf(+m[2], indexOf(MONTHS, m[1]) + 1, undefined, localToday(now)) })],
]

const TIME_RULES: Rule[] = [
  [word('(?:(?:um|ab|at)\\s+)?(\\d{1,2})(?::(\\d\\d))?\\s?(am|pm)'), (m) => (+m[1] >= 1 && +m[1] <= 12 ? { time: clock((+m[1] % 12) + (m[3].toLowerCase() === 'pm' ? 12 : 0), +(m[2] ?? 0)) } : undefined)],
  [word('(?:(?:um|ab|gegen)\\s+)?(\\d{1,2})(?:[:.](\\d\\d))?\\s?uhr(?:\\s+(\\d\\d))?'), (m) => ({ time: clock(+m[1], +(m[2] ?? m[3] ?? 0)) })],
  [word('(?:(?:um|ab|gegen|at)\\s+)?(\\d{1,2}):(\\d\\d)'), (m) => ({ time: clock(+m[1], +m[2]) })],
]
/** "um 16" says a time only next to a date or at the end: not in "um 3 Ecken". */
const BARE_HOUR = word('(?:um|at)\\s+(\\d{1,2})')

/** "jeden Freitag" is a repeat, "guten Morgen" a greeting. */
const NOT_AFTER = /(?:^|\s)(jede[nrms]?|every|each|guten|good|gestern|yesterday|last|letzte[nr]?)\s+$/i

function cut(text: string, m: RegExpExecArray): string {
  return `${text.slice(0, m.index)} ${text.slice(m.index + m[0].length)}`
}

/** The first rule that fits, and the text without it. */
function take(rules: Rule[], text: string, now: Date): { found: Found; rest: string; words: string } | null {
  for (const [pattern, read] of rules) {
    const m = pattern.exec(text)
    if (!m || NOT_AFTER.test(text.slice(0, m.index))) continue
    const found = read(m, now)
    if (found && (found.date || found.time)) return { found, rest: cut(text, m), words: m[0].trim() }
  }
  return null
}

/** Null when there is no date or time in it, or nothing else. */
export function parseDue(text: string, now: Date): ParsedDue | null {
  const day = take(DATE_RULES, text, now)
  let rest = day?.rest ?? text
  let at = take(TIME_RULES, rest, now)
  if (!at) {
    const m = BARE_HOUR.exec(rest)
    const time = m && (day || !rest.slice(m.index + m[0].length).trim()) ? clock(+m[1]) : undefined
    if (m && time) at = { found: { time }, rest: cut(rest, m), words: m[0].trim() }
  }
  if (at) rest = at.rest
  if (!day && !at) return null

  const title = rest.replace(/\s+/g, ' ').replace(/^[\s,:-]+|[\s,-]+$/g, '')
  if (!title) return null
  const time = at?.found.time ?? day?.found.time
  const today = localToday(now)
  // A time alone means the next time the clock shows it.
  const date = day?.found.date ?? (time! > clock(now.getHours(), now.getMinutes())! ? today : addDays(today, 1))
  return { title, date, ...(time && { time }), found: [day?.words, at?.words].filter(Boolean).join(' ') }
}
