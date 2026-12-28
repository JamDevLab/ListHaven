// Shopping suggestions: what a list has been bought with before. Pure functions; storage is in tasks/suggestionStore.ts.
import type { Task } from '../tasks/task'

/** One remembered item of a list; synced with the list's members (id = `<listId>:<name key>`). */
export interface Suggestion {
  id: string
  listId: string
  /** As typed last. */
  name: string
  quantity?: number
  unit?: string
  category?: string
  icon?: string
  uses: number
  /** UTC ms. */
  lastUsedAt: number
  deleted?: boolean
}

const DAY = 864e5

/** Trimmed, lower case, inner spaces collapsed: "  Oat   Milk " and "oat milk" are one item. */
export const normalize = (name: string): string => name.trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Row id. The server only allows `[A-Za-z0-9_-]` in id parts, so the normalized name is hashed (cyrb53, 53 bit).
 * shortcut: a collision (about 1 in 10^15 per pair of names) would merge two names; the name field keeps the readable text.
 */
export function suggestionId(listId: string, name: string): string {
  let h1 = 0xdeadbeef
  let h2 = 0x41c6ce57
  for (const ch of normalize(name)) {
    const c = ch.codePointAt(0)!
    h1 = Math.imul(h1 ^ c, 2654435761)
    h2 = Math.imul(h2 ^ c, 1597334677)
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
  return `${listId}:${(4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36)}`
}

/** Frecency: how often, weighted down by how long ago (half as much after 14 days). */
export const score = (s: Pick<Suggestion, 'uses' | 'lastUsedAt'>, now: number): number =>
  s.uses / (1 + Math.max(0, now - s.lastUsedAt) / DAY / 14)

const byScore = (now: number) => (a: Suggestion, b: Suggestion) =>
  score(b, now) - score(a, now) || a.name.localeCompare(b.name)

/** The most likely suggestion that continues what is typed (at least 1 character, and something left to add). */
export function bestCompletion(all: Suggestion[], typed: string, now: number): Suggestion | undefined {
  const prefix = typed.trimStart().toLowerCase()
  if (!prefix.trim()) return undefined
  return all
    .filter((s) => !s.deleted && s.name.length > prefix.length && s.name.toLowerCase().startsWith(prefix))
    .sort(byScore(now))[0]
}

/** Top `limit` suggestions by score whose name is not open in the list (`openNames` are normalized). */
export function oftenBought(all: Suggestion[], openNames: ReadonlySet<string>, now: number, limit = 8): Suggestion[] {
  return all
    .filter((s) => !s.deleted && !openNames.has(normalize(s.name)))
    .sort(byScore(now))
    .slice(0, limit)
}

/** Suggestions for the first fill: one per name over all tasks of the list (done ones too); uses = number of tasks. */
export function buildFirstFill(listId: string, tasks: Task[]): Suggestion[] {
  const byName = new Map<string, Suggestion>()
  for (const t of tasks) {
    if (t.deleted || t.parentId !== null || !normalize(t.title)) continue
    const id = suggestionId(listId, t.title)
    const at = Date.parse(t.doneAt ?? t.createdAt ?? '') || 0
    const old = byName.get(id)
    const newest = !old || at >= old.lastUsedAt
    byName.set(id, {
      id,
      listId,
      name: newest ? t.title.trim() : old.name,
      ...(newest ? fieldsOf(t) : fieldsOfSuggestion(old)),
      uses: (old?.uses ?? 0) + 1,
      lastUsedAt: Math.max(at, old?.lastUsedAt ?? 0),
    })
  }
  return [...byName.values()]
}

type Remembered = Pick<Suggestion, 'quantity' | 'unit' | 'category' | 'icon'>

/** The remembered fields of a task (only those it has). */
export function fieldsOf(t: Pick<Task, 'attrs' | 'icon'>): Remembered {
  const { quantity, unit, category } = t.attrs
  return {
    ...(typeof quantity === 'number' && { quantity }),
    ...(typeof unit === 'string' && unit && { unit }),
    ...(typeof category === 'string' && category && { category }),
    ...(t.icon && { icon: t.icon }),
  }
}

const fieldsOfSuggestion = ({ quantity, unit, category, icon }: Suggestion): Remembered => ({
  ...(quantity !== undefined && { quantity }),
  ...(unit && { unit }),
  ...(category && { category }),
  ...(icon && { icon }),
})
