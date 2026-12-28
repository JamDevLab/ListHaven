// What an import file becomes, whatever program it came from, and the one place that writes it.
import { generateNKeysBetween } from 'fractional-indexing'
import type { ListHavenDB } from '../db/db'
import { createListStore } from '../lists/listStore'
import { addTag, type Tag } from '../lists/tags'
import { normalize, type Suggestion } from '../listtypes/suggestions'
import type { SuggestionStore } from '../tasks/suggestionStore'
import type { Task } from '../tasks/task'

/** The server takes at most 100 KB per field, and a character is up to 4 bytes in UTF-8; this only stops odd files. */
export const MAX_TEXT = 20_000

export interface PlannedTask {
  /** Only used to link subtasks while importing. */
  key: string
  parentKey: string | null
  title: string
  note?: string
  dueDate?: string
  dueTime?: string
  /** Names; they become tags of the list. */
  tags?: string[]
  done: boolean
  doneAt?: string
  starred: boolean
  /** Values of list fields, such as the link or a quantity. */
  attrs?: Record<string, unknown>
}

export const newTask = (key: number, title: string): PlannedTask => ({ key: String(key), parentKey: null, title: title.slice(0, MAX_TEXT), done: false, starred: false })

export interface ImportPlan {
  lists: { name: string; tasks: PlannedTask[] }[]
  report: {
    lists: number
    tasks: number
    /** Deleted or untitled tasks. */
    skipped: number
    /** Task fields that are not imported, with the number of tasks that have them. */
    unmapped: Record<string, number>
  }
}

const content = (t: PlannedTask, now: string, userId: string) => ({
  ...(t.note && { note: t.note }),
  ...(t.dueDate && { dueDate: t.dueDate, ...(t.dueTime && { dueTime: t.dueTime }) }),
  ...(t.done && { doneAt: t.doneAt ?? now, doneBy: userId }),
})
const tagIds = (tags: Tag[], names: string[] = []) => tags.filter((x) => names.some((n) => n.toLowerCase() === x.name.toLowerCase())).map((x) => x.id)

type Create = Parameters<ReturnType<typeof createListStore>['create']>

/** Writes the planned lists and tasks in one transaction; the sync outbox records them like any change. */
export async function writePlan(db: ListHavenDB, plan: Pick<ImportPlan, 'lists'>, userId: string, choices: Partial<Create[0]> = {}, own?: Create[1]): Promise<string[]> {
  const lists = createListStore(db, { userId })
  const now = new Date().toISOString()
  return db.transaction('rw', [db.lists, db.listMembers, db.tasks, db.taskStars], async () => {
    const listIds: string[] = []
    for (const planned of plan.lists) {
      const list = await lists.create({ listType: 'todo', ...choices, name: planned.name }, own)
      const tags = planned.tasks.flatMap((t) => t.tags ?? []).reduce(addTag, [] as Tag[])
      if (tags.length) await db.lists.update(list.id, { tags })
      listIds.push(list.id)
      const ids = new Map(planned.tasks.map((t) => [t.key, crypto.randomUUID()]))
      const groups = new Map<string | null, PlannedTask[]>()
      for (const t of planned.tasks) {
        const parent = t.parentKey !== null && ids.has(t.parentKey) ? t.parentKey : null // it may have been left out
        groups.get(parent)?.push(t) ?? groups.set(parent, [t])
      }
      const rows = [...groups].flatMap(([parent, siblings]) => {
        const keys = generateNKeysBetween(null, null, siblings.length)
        return siblings.map((t, i): Task => ({
          id: ids.get(t.key)!,
          listId: list.id,
          parentId: parent === null ? null : ids.get(parent)!,
          title: t.title,
          done: t.done,
          position: keys[i],
          attrs: { ...t.attrs, ...(t.tags?.length && { tags: tagIds(tags, t.tags) }) },
          createdBy: userId,
          createdAt: now,
          ...content(t, now, userId),
        }))
      })
      await db.tasks.bulkAdd(rows)
      await db.taskStars.bulkPut(planned.tasks.filter((t) => t.starred).map((t) => ({ taskId: ids.get(t.key)!, userId, starredAt: now })))
    }
    return listIds
  })
}

/**
 * Adds planned entries below the tasks of a list, in one transaction; returns the undo.
 * With `suggestions` (shopping lists) an item that is done there is opened again and every item is remembered, as when typed.
 * The undo leaves new tags in the list.
 */
export async function addPlanned(db: ListHavenDB, listId: string, planned: PlannedTask[], userId: string, own: Record<string, unknown> = {}, suggestions?: SuggestionStore): Promise<() => Promise<void>> {
  await suggestions?.ensureFilled(listId)
  const known = new Map((await suggestions?.forList(listId))?.map((s): [string, Suggestion] => [normalize(s.name), s]))
  const now = new Date().toISOString()
  const { added, reopened } = await db.transaction('rw', [db.lists, db.tasks, db.taskStars], async () => {
    const before = (await db.lists.get(listId))?.tags ?? []
    const tags = planned.flatMap((p) => p.tags ?? []).reduce(addTag, before)
    if (tags.length > before.length) await db.lists.update(listId, { tags })
    const top = (await db.tasks.where('listId').equals(listId).toArray()).filter((x) => !x.deleted && x.parentId === null)
    const doneBefore = new Map(suggestions && top.filter((x) => x.done).map((x) => [normalize(x.title), x]))
    const last = top.reduce<string | null>((max, x) => (max === null || x.position > max ? x.position : max), null)
    const keys = generateNKeysBetween(last, null, planned.length)
    const reopened: Task[] = []
    const added: Task[] = []
    const ids = new Map<string, string>()
    for (const [i, p] of planned.entries()) {
      const name = normalize(p.title)
      const parentId = (p.parentKey !== null && ids.get(p.parentKey)) || null // it may have been left out
      const old = p.done || parentId ? undefined : doneBefore.get(name)
      if (old) {
        doneBefore.delete(name)
        reopened.push(old)
        ids.set(p.key, old.id)
        const { doneAt: _at, doneBy: _by, ...task } = old
        await db.tasks.put({ ...task, done: false, attrs: { ...task.attrs, ...own, ...p.attrs } })
        continue
      }
      const { icon, category } = known.get(name) ?? {}
      const id = crypto.randomUUID()
      ids.set(p.key, id)
      added.push({
        id,
        listId,
        parentId,
        title: p.title,
        done: p.done,
        position: keys[i],
        attrs: { ...(category && { category }), ...own, ...p.attrs, ...(p.tags?.length && { tags: tagIds(tags, p.tags) }) },
        createdBy: userId,
        createdAt: now,
        ...(icon && { icon }),
        ...content(p, now, userId),
      })
    }
    await db.tasks.bulkAdd(added)
    await db.taskStars.bulkPut(planned.filter((p) => p.starred && ids.has(p.key)).map((p) => ({ taskId: ids.get(p.key)!, userId, starredAt: now })))
    return { added, reopened }
  })
  if (suggestions) for (const task of [...added.filter((x) => x.parentId === null), ...reopened]) await suggestions.noteUse(task)
  return () =>
    db.transaction('rw', db.tasks, async () => {
      await db.tasks.bulkUpdate([
        ...added.map((x) => ({ key: x.id, changes: { deleted: true } })),
        ...reopened.map((x) => ({ key: x.id, changes: { done: true, doneAt: x.doneAt, doneBy: x.doneBy, attrs: x.attrs } })),
      ])
    })
}
