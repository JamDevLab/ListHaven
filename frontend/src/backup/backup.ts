// One JSON file with everything the user has on this device, and the way back. Addresses that can act as a
// secret (ntfy topic, webhook) and the sign-in stay out of the file.
import { generateNKeysBetween } from 'fractional-indexing'
import { LOCAL_USER, type List, type ListGroup, type ListHavenDB, type ListMember, type Reminder, type TaskStar } from '../db/db'
import { untouched } from '../db/untouched'
import { suggestionId, type Suggestion } from '../listtypes/suggestions'
import { photoOf } from '../photos/photo'
import { parseRepeat } from '../tasks/recurrence'
import type { Task } from '../tasks/task'

const FORMAT = 'listhaven-backup'
const VERSION = 1
/** The file is one text in memory, twice on Android; more photos than this could end the app. */
export const MAX_PHOTO_BYTES = 40e6

export interface Backup {
  format: typeof FORMAT
  version: number
  createdAt: string
  lists: List[]
  listMembers: ListMember[]
  listGroups: ListGroup[]
  tasks: Task[]
  taskStars: TaskStar[]
  reminders: Reminder[]
  suggestions: Suggestion[]
  quantityFromTitle?: boolean
  /** Large photos that only this device has, as base64 by their id; the others are on the server. */
  photos?: Record<string, string>
}

export async function createBackup(db: ListHavenDB, now = new Date()): Promise<Backup> {
  const tables = [db.lists, db.listMembers, db.listGroups, db.tasks, db.taskStars, db.reminders, db.suggestions, db.userSettings]
  const backup: Backup = await db.transaction('r', tables, async () => {
    const lists = await db.lists.filter((l) => !l.deleted).toArray()
    const listIds = new Set(lists.map((l) => l.id))
    const tasks = await db.tasks.filter((x) => !x.deleted && listIds.has(x.listId)).toArray()
    const taskIds = new Set(tasks.map((x) => x.id))
    return {
      format: FORMAT,
      version: VERSION,
      createdAt: now.toISOString(),
      lists,
      listMembers: await db.listMembers.filter((m) => m.userId === LOCAL_USER && listIds.has(m.listId)).toArray(),
      listGroups: await db.listGroups.filter((g) => !g.deleted).toArray(),
      tasks,
      taskStars: await db.taskStars.filter((s) => !s.deleted && s.userId === LOCAL_USER && taskIds.has(s.taskId)).toArray(),
      reminders: await db.reminders.filter((r) => !r.deleted && r.userId === LOCAL_USER && taskIds.has(r.taskId)).toArray(),
      suggestions: await db.suggestions.filter((s) => !s.deleted && listIds.has(s.listId)).toArray(),
      quantityFromTitle: (await db.userSettings.get(LOCAL_USER))?.quantityFromTitle,
    }
  })
  const photos = await photosOf(db, backup.tasks)
  return Object.keys(photos).length ? { ...backup, photos } : backup
}

/** The newest first, as far as they fit. */
async function photosOf(db: ListHavenDB, tasks: Task[]): Promise<Record<string, string>> {
  const found = await db.photos.bulkGet(tasks.flatMap((x) => photoOf(x)?.id ?? []))
  const own = found.filter((p) => p !== undefined && p.state !== 'stored').sort((a, b) => b!.usedAt - a!.usedAt)
  const out: Record<string, string> = {}
  let left = MAX_PHOTO_BYTES
  for (const p of own) {
    if ((left -= p!.blob.size) < 0) break
    out[p!.id] = toBase64(new Uint8Array(await p!.blob.arrayBuffer()))
  }
  return out
}

function toBase64(bytes: Uint8Array): string {
  let binary = ''
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(binary)
}
const toBlob = (base64: string) => new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], { type: 'image/jpeg' })

type Raw = Record<string, unknown>
type Check = (v: unknown) => boolean
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const text: Check = (v) => typeof v === 'string'
const flag: Check = (v) => typeof v === 'boolean'
const number: Check = (v) => Number.isFinite(v)
const oneOf = (...values: unknown[]): Check => (v) => values.includes(v)
const matches = (re: RegExp): Check => (v) => typeof v === 'string' && re.test(v)
const instant: Check = (v) => matches(/^\d{4}-\d\d-\d\dT/)(v) && !Number.isNaN(Date.parse(v as string))

/** `/9j/` is how every JPEG starts in base64. */
const jpeg: Check = (v) => typeof v === 'string' && v.length <= 4e6 && v.length % 4 === 0 && v.startsWith('/9j/') && /^[A-Za-z0-9+/]+={0,2}$/.test(v)

// The fields that are read back; a value of the wrong kind is left out, so an edited file cannot break the app or the sync.
const named: Check = (v) => Array.isArray(v) && v.every((x) => isObject(x) && text(x.id) && (x.name === undefined || text(x.name)))
const LIST: Record<string, Check> = {
  id: text, name: text, listType: text, icon: text, addToTop: flag, extraFields: (v) => Array.isArray(v) && v.every((f) => isObject(f) && text(f.key) && text(f.kind) && isObject(f.label)),
  deleteDoneAfterWeeks: number, categoryOrder: (v) => Array.isArray(v) && v.every(text), lastResetAt: Number.isSafeInteger as Check, resetEvery: oneOf('daily', 'weekly', 'off'), photos: flag, grouped: flag,
  tags: (v) => Array.isArray(v) && v.every((x) => isObject(x) && text(x.id) && text(x.name) && text(x.color)),
  columns: named, categories: named,
}
const MEMBER: Record<string, Check> = { listId: text, sortKey: text, groupId: text, pinned: flag, archived: flag, viewSort: oneOf('own', 'due', 'title'), name: text }
const GROUP: Record<string, Check> = { id: text, name: text, sortKey: text, collapsed: flag }
const TASK: Record<string, Check> = {
  id: text, listId: text, parentId: text, title: text, done: flag, doneAt: instant, doneBy: oneOf(LOCAL_USER), rrule: (v) => text(v) && parseRepeat(v as string) !== null,
  lastDoneAt: instant, lastDoneBy: oneOf(LOCAL_USER), createdAt: instant, position: text, note: text, dueDate: (v) => matches(/^\d{4}-\d\d-\d\d$/)(v) && !Number.isNaN(Date.parse(v as string)),
  dueTime: matches(/^([01]\d|2[0-3]):[0-5]\d$/), icon: text, attrs: isObject,
}
const STAR: Record<string, Check> = { taskId: text, starredAt: instant }
const REMINDER: Record<string, Check> = { taskId: text, remindAt: Number.isSafeInteger as Check }
const SUGGESTION: Record<string, Check> = { listId: text, name: text, quantity: number, unit: text, category: text, icon: text, uses: number, lastUsedAt: number }

function rows<T>(json: Raw, table: string, checks: Record<string, Check>, required: string[]): T[] {
  const all = Array.isArray(json[table]) ? json[table].filter(isObject) : []
  return all
    .map((raw) => Object.fromEntries(Object.entries(checks).flatMap(([k, ok]) => (ok(raw[k]) ? [[k, raw[k]]] : []))))
    .filter((row) => required.every((k) => k in row)) as T[]
}
const unique = <T extends { id: string }>(all: T[]): T[] => [...new Map(all.map((r) => [r.id, r])).values()]

export class NotABackup extends Error {}
/** Written by a newer app version, which may store things this one would lose. */
export class NewerBackup extends Error {}

export function parseBackup(source: string): Backup {
  let json: unknown
  try {
    json = JSON.parse(source)
  } catch {
    throw new NotABackup()
  }
  if (!isObject(json) || json.format !== FORMAT || typeof json.version !== 'number') throw new NotABackup()
  if (json.version > VERSION) throw new NewerBackup()
  const lists = unique(rows<List>(json, 'lists', LIST, ['id', 'name', 'listType']))
  const listIds = new Set(lists.map((l) => l.id))
  return {
    format: FORMAT,
    version: json.version,
    createdAt: instant(json.createdAt) ? (json.createdAt as string) : '',
    lists,
    listMembers: rows(json, 'listMembers', MEMBER, ['listId']),
    listGroups: unique(rows<ListGroup>(json, 'listGroups', GROUP, ['id', 'name'])),
    tasks: unique(rows<Task>(json, 'tasks', TASK, ['id', 'listId', 'title'])).filter((x) => listIds.has(x.listId)),
    taskStars: rows(json, 'taskStars', STAR, ['taskId', 'starredAt']),
    reminders: rows(json, 'reminders', REMINDER, ['taskId', 'remindAt']),
    suggestions: rows(json, 'suggestions', SUGGESTION, ['listId', 'name', 'uses', 'lastUsedAt']),
    ...(isObject(json.photos) && { photos: Object.fromEntries(Object.entries(json.photos).filter(([, v]) => jpeg(v))) as Record<string, string> }),
    ...(flag(json.quantityFromTitle) && { quantityFromTitle: json.quantityFromTitle as boolean }),
  }
}

/** The same input always gives the same id, so a second import of a file finds what the first one added. */
async function derivedId(id: string, scope: string): Promise<string> {
  const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(`${scope}:${id}`)))
  const hex = [...hash.slice(0, 16)].map((b) => b.toString(16).padStart(2, '0')).join('')
  return hex.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5')
}

/**
 * The id a list of the file gets here, or null when the list is on this device already. Never the id in the file:
 * the server may know that one as deleted or as someone else's, and would then take the restored list away again.
 */
async function idFor(db: ListHavenDB, id: string, scopes: string[]): Promise<string | null> {
  const inFile = await db.lists.get(id)
  if (inFile && !inFile.deleted) return null
  let free = id
  for (const scope of scopes) {
    let taken: List | undefined
    free = id
    do {
      free = await derivedId(free, scope)
      taken = await db.lists.get(free)
      if (taken && !taken.deleted) return null
    } while (taken)
  }
  return free
}

const byKey = <T>(key: (x: T) => string | undefined) => (a: T, b: T) => ((key(a) ?? '') < (key(b) ?? '') ? -1 : 1)

/** Adds the lists of the file that are not on this device; the others stay exactly as they are. Returns the ids of the added lists. */
export async function importBackup(db: ListHavenDB, backup: Backup): Promise<string[]> {
  const accountId = (await db.syncMeta.get('accountId'))?.value as string | undefined
  // Hashing is asynchronous outside IndexedDB, which would end the transaction: ids first.
  const listIds = new Map<string, string>()
  for (const list of backup.lists) {
    const id = await idFor(db, list.id, accountId ? [LOCAL_USER, accountId] : [LOCAL_USER])
    if (id) listIds.set(list.id, id)
  }
  // New ids for the photos too: under the old ones the server may have them in a list that is gone.
  const photoIds = new Map(backup.tasks.flatMap((x) => (listIds.has(x.listId) && photoOf(x)?.id) || []).map((id) => [id, crypto.randomUUID() as string]))
  const photos = Object.entries(backup.photos ?? {}).filter(([id]) => photoIds.has(id)).map(([id, data]) => ({ id: photoIds.get(id)!, blob: toBlob(data), state: 'waiting' as const, usedAt: Date.now() }))
  const tables = [db.lists, db.listMembers, db.listGroups, db.tasks, db.taskStars, db.reminders, db.suggestions, db.userSettings, db.photos]
  return db.transaction('rw', tables, async () => {
    const members = new Map(backup.listMembers.map((m) => [m.listId, m]))
    const lists = backup.lists.filter((l) => listIds.has(l.id)).sort(byKey((l) => members.get(l.id)?.sortKey))
    if (!lists.length) return []
    // The empty start list of a new app makes way for the restored lists.
    if (!accountId && (await untouched(db))) await db.lists.filter((l) => !l.deleted).modify({ deleted: true })

    const groupIds = await importGroups(db, backup.listGroups, new Set(lists.map((l) => members.get(l.id)?.groupId)))
    const lastKey = (await db.listMembers.where('userId').equals(LOCAL_USER).toArray()).map((m) => m.sortKey).sort().at(-1)
    const sortKeys = generateNKeysBetween(lastKey || null, null, lists.length)
    await db.lists.bulkAdd(lists.map((l) => ({ ...l, id: listIds.get(l.id)!, extraFields: l.extraFields ?? [], addToTop: l.addToTop ?? true, deleteDoneAfterWeeks: l.deleteDoneAfterWeeks ?? null })))
    await db.listMembers.bulkPut(
      lists.map((l, i) => {
        const m = members.get(l.id)
        return {
          pinned: false, archived: false, viewSort: 'own', ...m,
          listId: listIds.get(l.id)!, userId: LOCAL_USER, role: 'owner', sortKey: sortKeys[i], groupId: groupIds.get(m?.groupId ?? '') ?? null,
        }
      }),
    )

    const old = backup.tasks.filter((x) => listIds.has(x.listId))
    const taskIds = new Map(old.map((x) => [x.id, crypto.randomUUID() as string]))
    await db.tasks.bulkAdd(planTasks(old, listIds, taskIds, photoIds))
    await db.photos.bulkAdd(photos)
    const known = <T extends { taskId: string }>(all: T[]) => all.filter((r) => taskIds.has(r.taskId)).map((r) => ({ ...r, taskId: taskIds.get(r.taskId)!, userId: LOCAL_USER }))
    await db.taskStars.bulkPut(known(backup.taskStars))
    await db.reminders.bulkPut(known(backup.reminders))
    await db.suggestions.bulkPut(
      backup.suggestions.filter((s) => listIds.has(s.listId)).map((s) => ({ ...s, listId: listIds.get(s.listId)!, id: suggestionId(listIds.get(s.listId)!, s.name) })),
    )
    const settings = (await db.userSettings.get(LOCAL_USER)) ?? { id: LOCAL_USER }
    if (settings.quantityFromTitle === undefined && backup.quantityFromTitle !== undefined) {
      await db.userSettings.put({ ...settings, quantityFromTitle: backup.quantityFromTitle })
    }
    return lists.map((l) => listIds.get(l.id)!)
  })
}

/** Adds the list groups in use, or takes the ones of the same name that exist. Returns their ids by the id in the file. */
async function importGroups(db: ListHavenDB, groups: ListGroup[], used: Set<string | null | undefined>): Promise<Map<string, string>> {
  const own = await db.listGroups.where('userId').equals(LOCAL_USER).toArray()
  const byName = new Map(own.filter((g) => !g.deleted).map((g) => [g.name, g.id]))
  const wanted = groups.filter((g) => used.has(g.id)).sort(byKey((g) => g.sortKey))
  const missing = wanted.filter((g) => !byName.has(g.name))
  const sortKeys = generateNKeysBetween(own.map((g) => g.sortKey).sort().at(-1) || null, null, missing.length)
  const added = missing.map((g, i): ListGroup => ({ id: crypto.randomUUID(), userId: LOCAL_USER, name: g.name, sortKey: sortKeys[i], collapsed: g.collapsed ?? false }))
  await db.listGroups.bulkAdd(added)
  return new Map(wanted.map((g) => [g.id, byName.get(g.name) ?? added[missing.indexOf(g)].id]))
}

/** Tasks under their new ids, in the order of the file with fresh positions; a subtask without its task becomes a task. */
function planTasks(old: Task[], listIds: Map<string, string>, taskIds: Map<string, string>, photoIds: Map<string, string>): Task[] {
  const byId = new Map(old.map((x) => [x.id, x]))
  const parentOf = (x: Task): string | null => {
    const parent = byId.get(x.parentId ?? '')
    return parent && parent.id !== x.id && parent.listId === x.listId && !byId.has(parent.parentId ?? '') ? parent.id : null
  }
  const siblings = new Map<string, Task[]>()
  for (const x of old) {
    const key = `${x.listId} ${parentOf(x)}`
    siblings.get(key)?.push(x) ?? siblings.set(key, [x])
  }
  return [...siblings.values()].flatMap((group) => {
    const keys = generateNKeysBetween(null, null, group.length)
    return group.sort(byKey((x) => x.position)).map((x, i) => {
      const parentId = parentOf(x)
      // CalDAV names belong to the old task on the server.
      const { davName: _name, icalUid: _uid, assignee: _who, photo: _photo, ...attrs } = x.attrs ?? {}
      const photo = photoOf(x)
      if (photo) attrs.photo = { ...photo, id: photoIds.get(photo.id)! }
      return { ...x, id: taskIds.get(x.id)!, listId: listIds.get(x.listId)!, parentId: parentId && taskIds.get(parentId)!, done: x.done ?? false, position: keys[i], createdBy: LOCAL_USER, attrs }
    })
  })
}
