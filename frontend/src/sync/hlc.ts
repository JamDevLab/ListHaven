// Hybrid logical clock: wall-clock milliseconds plus a counter plus the origin (device/server) id.
// Encoded so that plain string comparison is the total order; the origin breaks ties. Mirrors backend/listhaven/sync/hlc.py.

const PATTERN = /^([0-9]{15}):([0-9]{5}):([a-z0-9-]{1,64})$/
const MAX_COUNTER = 99_999
/** The server refuses changes stamped further ahead of its clock than this. */
export const MAX_AHEAD_MS = 60 * 60 * 1000

interface Parts {
  ms: number
  counter: number
  origin: string
}

export const isValidHlc = (h: string): boolean => PATTERN.test(h)

function parse(h: string): Parts {
  const m = PATTERN.exec(h)
  if (!m) throw new Error(`invalid HLC: ${JSON.stringify(h)}`)
  return { ms: Number(m[1]), counter: Number(m[2]), origin: m[3] }
}

function format(ms: number, counter: number, origin: string): string {
  if (counter > MAX_COUNTER) [ms, counter] = [ms + 1, 0]
  return `${String(ms).padStart(15, '0')}:${String(counter).padStart(5, '0')}:${origin}`
}

/** Next timestamp for a local change. */
export function tick(last: string, now: number): string {
  const l = parse(last)
  const ms = Math.max(l.ms, now)
  return format(ms, ms === l.ms ? l.counter + 1 : 0, l.origin)
}

/** Next local timestamp after seeing a remote one, so later local changes sort after it. */
export function receive(last: string, remote: string, now: number): string {
  const l = parse(last)
  const r = parse(remote)
  const ms = Math.max(l.ms, r.ms, now)
  const counter =
    ms === l.ms && ms === r.ms ? Math.max(l.counter, r.counter) + 1 : ms === l.ms ? l.counter + 1 : ms === r.ms ? r.counter + 1 : 0
  return format(ms, counter, l.origin)
}

export const tooFarAhead = (h: string, now: number): boolean => parse(h).ms > now + MAX_AHEAD_MS
