// What syncs: the fields of each entity, how local rows map to server ids, and how a field change is applied to a row.

/** The device acts as this user until it signs in; the sync boundary translates it to the account id. */
export const LOCAL_USER = 'local'

export type Entity = 'lists' | 'listMembers' | 'listGroups' | 'userSettings' | 'tasks' | 'taskStars' | 'reminders' | 'suggestions'
export type Row = Record<string, unknown>

interface EntityDef {
  /** Synced fields; everything else is local or server-managed. */
  fields: string[]
  /** Written only by the server: applied when pulled, never sent. */
  serverFields?: string[]
  /** Fields that keep `null` when a change sets them to null; for all others the key is removed. */
  nullable: string[]
  /** Each key of `attrs` is its own field (`attrs.quantity`). */
  hasAttrs?: boolean
  /** Values for fields a change has not set yet when a pulled row is created. */
  defaults: () => Row
}

export const ENTITIES: Record<Entity, EntityDef> = {
  lists: {
    fields: ['name', 'listType', 'extraFields', 'addToTop', 'deleteDoneAfterWeeks', 'categoryOrder', 'lastResetAt', 'resetEvery', 'tags', 'columns', 'categories', 'icon', 'photos', 'grouped', 'shoppingAt', 'shoppingBy', 'deleted'],
    nullable: ['deleteDoneAfterWeeks'],
    serverFields: ['memberCount'],
    defaults: () => ({ extraFields: [], addToTop: true, deleteDoneAfterWeeks: null }),
  },
  listMembers: {
    fields: ['sortKey', 'groupId', 'pinned', 'archived', 'viewSort', 'name', 'notify'],
    nullable: ['groupId'],
    serverFields: ['role'],
    // Until the server's role row arrives the device may not edit (the server would reject it anyway).
    defaults: () => ({ role: 'viewer', sortKey: '', groupId: null, pinned: false, archived: false, viewSort: 'own' }),
  },
  listGroups: {
    fields: ['name', 'sortKey', 'collapsed', 'deleted'],
    nullable: [],
    defaults: () => ({ sortKey: '', collapsed: false }),
  },
  // One row per account; locally its id is `local` (see `serverId` / `localKey`).
  userSettings: { fields: ['quantityFromTitle', 'ntfyUrl', 'webhookUrl', 'reminderWebhookUrl'], nullable: [], defaults: () => ({}) },
  tasks: {
    fields: ['listId', 'parentId', 'title', 'done', 'doneAt', 'doneBy', 'rrule', 'lastDoneAt', 'lastDoneBy', 'createdBy', 'createdAt', 'position', 'note', 'dueDate', 'dueTime', 'icon', 'deleted'],
    nullable: ['parentId'],
    hasAttrs: true,
    defaults: () => ({ title: '', done: false, parentId: null, position: '', attrs: {} }),
  },
  taskStars: { fields: ['starredAt', 'deleted'], nullable: [], defaults: () => ({}) },
  reminders: { fields: ['remindAt', 'deleted'], nullable: [], defaults: () => ({}) },
  // List scope; the id is `<listId>:<name key>` and the listId is read from it.
  suggestions: { fields: ['name', 'quantity', 'unit', 'category', 'icon', 'uses', 'lastUsedAt', 'deleted'], nullable: [], defaults: () => ({ name: '', uses: 0, lastUsedAt: 0 }) },
}

export const isEntity = (name: string): name is Entity => name in ENTITIES

/** Fields that hold a user id: `local` on the device, the account id on the server. */
const USER_FIELDS = ['doneBy', 'lastDoneBy', 'createdBy', 'attrs.assignee', 'shoppingBy']
const toAccount = (userId: unknown, accountId: string) => (userId === LOCAL_USER ? accountId : userId)
const toLocal = (userId: string, accountId: string) => (userId === accountId ? LOCAL_USER : userId)

/** Id of a row on the server: compound ids join their parts with `:`, the local user becomes the account id. */
export function serverId(entity: Entity, row: Row, accountId: string): string {
  if (entity === 'listMembers') return `${row.listId}:${toAccount(row.userId, accountId)}`
  if (entity === 'taskStars' || entity === 'reminders') return `${row.taskId}:${toAccount(row.userId, accountId)}`
  if (entity === 'userSettings') return accountId
  return String(row.id)
}

/** Primary key of the local row for a server id, plus the key fields the row must carry. */
export function localKey(entity: Entity, id: string, accountId: string): { key: unknown; keyFields: Row } {
  if (entity === 'listMembers' || entity === 'taskStars' || entity === 'reminders') {
    const [first, second] = id.split(':')
    const userId = toLocal(second, accountId)
    const idField = entity === 'listMembers' ? 'listId' : 'taskId'
    return { key: [first, userId], keyFields: { [idField]: first, userId } }
  }
  if (entity === 'userSettings') return { key: LOCAL_USER, keyFields: { id: LOCAL_USER } }
  // List groups are filtered by `userId` in the store.
  if (entity === 'suggestions') return { key: id, keyFields: { id, listId: id.split(':')[0] } }
  return { key: id, keyFields: entity === 'listGroups' ? { id, userId: LOCAL_USER } : { id } }
}

function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b) return false
  if (Array.isArray(a) !== Array.isArray(b)) return false
  const ka = Object.keys(a)
  const kb = Object.keys(b)
  return ka.length === kb.length && ka.every((k) => k in b && sameValue((a as Row)[k], (b as Row)[k]))
}

/** Field changes (without HLC) that turn `old` into `row`. A new row emits all its fields; a missing field counts as null. */
export function diffRow(entity: Entity, old: Row | undefined, row: Row, accountId: string): { field: string; value: unknown }[] {
  const def = ENTITIES[entity]
  const out: { field: string; value: unknown }[] = []
  const compare = (field: string, before: unknown, after: unknown) => {
    const changed = old ? !sameValue(before ?? null, after ?? null) : after !== undefined
    if (!changed) return
    const value = after ?? null
    out.push({ field, value: USER_FIELDS.includes(field) ? toAccount(value, accountId) : value })
  }
  for (const f of def.fields) compare(f, old?.[f], row[f])
  if (def.hasAttrs) {
    const before = (old?.attrs ?? {}) as Row
    const after = (row.attrs ?? {}) as Row
    for (const k of new Set([...Object.keys(before), ...Object.keys(after)])) compare(`attrs.${k}`, before[k], after[k])
  }
  return out
}

/** Applies one incoming field to `row` in place (null rule: see `ENTITIES`). Unknown fields are ignored. */
export function setField(entity: Entity, row: Row, field: string, value: unknown, accountId: string): void {
  const def = ENTITIES[entity]
  if (USER_FIELDS.includes(field) && typeof value === 'string') value = toLocal(value, accountId)
  if (def.hasAttrs && field.startsWith('attrs.')) {
    const attrs = { ...(row.attrs as Row) }
    if (value === null) delete attrs[field.slice(6)]
    else attrs[field.slice(6)] = value
    row.attrs = attrs
    return
  }
  if (!def.fields.includes(field) && !def.serverFields?.includes(field)) return
  if (value === null && !def.nullable.includes(field)) delete row[field]
  else row[field] = value
}

/** A new local row for a pulled id, with defaults for fields no change has set yet. */
export const newRow = (entity: Entity, id: string, accountId: string): Row => {
  const { keyFields } = localKey(entity, id, accountId)
  return { ...ENTITIES[entity].defaults(), ...keyFields }
}
