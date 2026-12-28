import type { ListHavenDB } from '../db/db'
import { buildFirstFill, fieldsOf, normalize, suggestionId, type Suggestion } from '../listtypes/suggestions'
import type { Task } from './task'

/** A key set to `undefined` removes that detail. */
export type SuggestionChanges = Partial<Pick<Suggestion, 'name' | 'quantity' | 'unit' | 'category' | 'icon'>>

export const FILLED = 'suggestionsFilled:'

/** Reads and writes the suggestions of shopping lists (see listtypes/suggestions.ts for the pure parts). */
export function createSuggestionStore(db: ListHavenDB, { now = () => Date.now() }: { now?: () => number } = {}) {
  return {
    /** Remembered items of a list that were not forgotten, unordered. */
    async forList(listId: string): Promise<Suggestion[]> {
      return (await db.suggestions.where('listId').equals(listId).toArray()).filter((s) => !s.deleted)
    },

    /**
     * An item was added or ticked: uses + 1, last use now, last quantity and unit. Icon and category stay when the item
     * has none (added by another app, or before they were learned); `learn` is what removes them.
     * A forgotten suggestion starts again at 1.
     */
    async noteUse(task: Pick<Task, 'listId' | 'title' | 'attrs' | 'icon'>): Promise<void> {
      const name = task.title.trim()
      if (!name) return
      const id = suggestionId(task.listId, name)
      const old = await db.suggestions.get(id)
      await db.suggestions.put({
        id,
        listId: task.listId,
        name,
        ...(old?.icon && !old.deleted && { icon: old.icon }),
        ...(old?.category && !old.deleted && { category: old.category }),
        ...fieldsOf(task),
        uses: (old && !old.deleted ? old.uses : 0) + 1,
        lastUsedAt: now(),
      })
    },

    /** Details of an item were changed: remember them now, not only when it is ticked. A forgotten name stays forgotten. */
    async learn(before: Task, after: Task): Promise<void> {
      const [was, is] = [fieldsOf(before), fieldsOf(after)]
      const changed = (['quantity', 'unit', 'category', 'icon'] as const).filter((key) => was[key] !== is[key])
      const id = suggestionId(after.listId, after.title)
      if (!changed.length || (await db.suggestions.get(id))?.deleted) return
      await db.suggestions.update(id, Object.fromEntries(changed.map((key) => [key, is[key]])))
    },

    /**
     * Correct a suggestion. The id comes from the name, so a new name makes a new row (joined with one that has it already);
     * returns its id. Items of that name on the list are renamed too: ticking one would bring the old name back.
     */
    async edit(id: string, changes: SuggestionChanges): Promise<string> {
      return db.transaction('rw', db.suggestions, db.tasks, async () => {
        const old = await db.suggestions.get(id)
        if (!old) return id
        const next = { ...old, ...changes }
        next.id = suggestionId(old.listId, next.name)
        const same = next.id === id ? undefined : await db.suggestions.get(next.id)
        if (same && !same.deleted) {
          next.uses += same.uses
          next.lastUsedAt = Math.max(next.lastUsedAt, same.lastUsedAt)
        }
        await db.suggestions.put(Object.fromEntries(Object.entries(next).filter(([, v]) => v !== undefined)) as unknown as Suggestion)
        if (next.id !== id) await db.suggestions.update(id, { deleted: true })
        if (next.name !== old.name) {
          const items = await db.tasks.where('listId').equals(old.listId).filter((t) => !t.deleted && t.parentId === null && normalize(t.title) === normalize(old.name)).primaryKeys()
          await db.tasks.bulkUpdate(items.map((key) => ({ key, changes: { title: next.name } })))
        }
        return next.id
      })
    },

    /** Forget one suggestion (a tombstone, so other devices learn about it). */
    async forget(id: string): Promise<void> {
      await db.suggestions.update(id, { deleted: true })
    },

    async forgetAll(listId: string): Promise<void> {
      const ids = (await db.suggestions.where('listId').equals(listId).primaryKeys()) as string[]
      await db.suggestions.bulkUpdate(ids.map((key) => ({ key, changes: { deleted: true } })))
    },

    /**
     * Once per list: builds suggestions from its existing tasks, done ones included. Skipped when the list already
     * has suggestions (another device filled it, or the list is new), so counts are set once, never added twice.
     */
    async ensureFilled(listId: string): Promise<void> {
      const key = FILLED + listId
      if (await db.syncMeta.get(key)) return
      await db.transaction('rw', db.suggestions, db.tasks, db.syncMeta, async () => {
        if (await db.syncMeta.get(key)) return
        if ((await db.suggestions.where('listId').equals(listId).count()) === 0) {
          await db.suggestions.bulkPut(buildFirstFill(listId, await db.tasks.where('listId').equals(listId).toArray()))
        }
        await db.syncMeta.put({ key, value: true })
      })
    },
  }
}

export type SuggestionStore = ReturnType<typeof createSuggestionStore>
