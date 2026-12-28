// Applies one pulled page of field changes to the local tables in a single transaction.
import Dexie from 'dexie'
import type { ListHavenDB } from '../db/db'
import { isEntity, localKey, newRow, setField, type Entity, type Row } from './fields'
import { receive } from './hlc'
import { fieldKey, type FieldChange } from './merge'
import { photoOf } from '../photos/photo'
import type { Task } from '../tasks/task'
import { markTransactionRemote, type MetaRow } from './outbox'

/** What a reminder depends on. */
const dueKey = (row: Row) => JSON.stringify([row.dueDate, row.dueTime, (row.attrs as Task['attrs'] | undefined)?.assignee])

/** What the pulled pages brought. */
export interface Pulled {
  /** The tasks with a new date or assignee as they were. */
  before: Map<string, Task>
  /** Tasks this device did not have. */
  added: Set<string>
  /** Lists where someone said that they are going shopping. */
  shopping: Set<string>
}

export interface Page {
  changes: FieldChange[]
  cursor: number
}

/**
 * Applies a page and returns the lists this device just joined (their older rows need a backfill).
 * `cursorKey` is where the page's cursor is saved: `cursor` for the normal pull, `backfill:<list>` for a backfill.
 */
export async function applyPage(db: ListHavenDB, page: Page, now: () => number, cursorKey = 'cursor', pulled?: Pulled): Promise<string[]> {
  const tables = [db.lists, db.listMembers, db.listGroups, db.userSettings, db.tasks, db.taskStars, db.reminders, db.suggestions]
  return db.transaction('rw', [...tables, db.photos, db.outbox, db.syncMeta], async () => {
    markTransactionRemote()
    const accountId = (await db.syncMeta.get('accountId'))?.value as string

    // The server's role rows: a new list to load, or a membership that ended.
    const joined: string[] = []
    const removed: string[] = []
    for (const c of page.changes) {
      if (c.entity !== 'listMembers' || c.field !== 'role') continue
      const listId = c.id.split(':')[0]
      if (c.value === null) removed.push(listId)
      // A list this page brings itself (created on another device of this account) needs no backfill;
      // the server's memberCount row alone does not count, it also comes for a list just joined.
      else if (!(await db.lists.get(listId)) && !page.changes.some((x) => x.entity === 'lists' && x.id === listId && x.field !== 'memberCount')) {
        joined.push(listId)
      }
    }

    // Pending local changes, found through the outbox index (not by scanning): the newest HLC per field.
    const known = page.changes.filter((c) => isEntity(c.entity))
    const pending = new Map<string, string>()
    const entries = await db.outbox.where('[entity+id+field]').anyOf(known.map((c) => [c.entity, c.id, c.field])).toArray()
    for (const e of entries) {
      if (e.hlc > (pending.get(fieldKey(e)) ?? '')) pending.set(fieldKey(e), e.hlc)
    }

    const byRow = new Map<Entity, Map<string, FieldChange[]>>()
    for (const c of known) {
      const rows = byRow.get(c.entity as Entity) ?? new Map<string, FieldChange[]>()
      rows.set(c.id, [...(rows.get(c.id) ?? []), c])
      byRow.set(c.entity as Entity, rows)
    }

    for (const [entity, rows] of byRow) {
      const table = db.table<Row, unknown>(entity)
      const ids = [...rows.keys()]
      const existing = await table.bulkGet(ids.map((id) => localKey(entity, id, accountId).key))
      const updated: Row[] = []
      ids.forEach((id, i) => {
        const row = existing[i] ?? newRow(entity, id, accountId)
        const old = { ...row, attrs: { ...(row.attrs as object) } }
        let touched = false
        for (const c of rows.get(id)!) {
          // The server only sends its current winner, so a change wins unless a newer one waits in the outbox.
          if ((pending.get(fieldKey(c)) ?? '') > c.hlc) continue
          setField(entity, row, c.field, c.value, accountId)
          touched = true
        }
        if (!touched) return
        updated.push(row)
        if (!pulled) return
        if (entity === 'lists' && row.shoppingAt && row.shoppingAt !== (old as Row).shoppingAt) pulled.shopping.add(id)
        if (entity !== 'tasks') return
        if (!existing[i]) pulled.added.add(id)
        else if (!pulled.before.has(id) && dueKey(old) !== dueKey(row)) pulled.before.set(id, old as unknown as Task)
      })
      await table.bulkPut(updated)
    }

    // After the whole page: a task whose list is not on this device moved away (or its list is gone).
    const taskIds = [...(byRow.get('tasks')?.keys() ?? [])]
    const tasks = (await db.tasks.bulkGet(taskIds)).filter((t) => t !== undefined)
    const lists = new Set((await db.lists.bulkGet([...new Set(tasks.map((t) => t.listId))])).filter((l) => l).map((l) => l!.id))
    await removeTasks(db, tasks.filter((t) => !lists.has(t.listId)).map((t) => t.id))
    for (const listId of removed) {
      await removeTasks(db, await db.tasks.where('listId').equals(listId).primaryKeys())
      await db.listMembers.where('[listId+userId]').between([listId, Dexie.minKey], [listId, Dexie.maxKey]).delete()
      await db.suggestions.where('listId').equals(listId).delete()
      await db.lists.delete(listId)
    }

    const meta = db.syncMeta as Dexie.Table<MetaRow, string>
    const clock = await meta.get('hlc')
    if (clock) {
      const t = now()
      await meta.put({ key: 'hlc', value: page.changes.reduce((h, c) => receive(h, c.hlc, t), clock.value as string) })
    }
    await meta.put({ key: cursorKey, value: page.cursor })
    return joined.filter((id) => !removed.includes(id))
  })
}

async function removeTasks(db: ListHavenDB, ids: string[]): Promise<void> {
  if (!ids.length) return
  const gone = new Set(ids)
  await db.taskStars.filter((s) => gone.has(s.taskId)).delete()
  await db.reminders.filter((r) => gone.has(r.taskId)).delete()
  // The large pictures of a list one is no longer in.
  await db.photos.bulkDelete((await db.tasks.bulkGet(ids)).flatMap((t) => (t && photoOf(t)?.id) ?? []))
  await db.tasks.bulkDelete(ids)
}
