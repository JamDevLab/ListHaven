// Tags belong to one list: the list stores their names and colours, a task the ids of its tags (`attrs.tags`).
import type { Task } from '../tasks/task'

/** Stored values; what they look like is in app.css. */
export const TAG_COLORS = ['red', 'orange', 'yellow', 'green', 'teal', 'blue', 'purple', 'grey'] as const
export type TagColor = (typeof TAG_COLORS)[number]

export interface Tag {
  id: string
  name: string
  color: TagColor
}

/** Values come from other devices too, so anything but a list of ids counts as no tags. */
const idsOf = (value: unknown): string[] => (Array.isArray(value) ? value.filter((x) => typeof x === 'string') : [])

/** The tags of a task in the list's order; tags the list no longer has are left out. */
export const tagsOf = (task: Pick<Task, 'attrs'>, tags: Tag[] = []): Tag[] => {
  const ids = idsOf(task.attrs.tags)
  return ids.length ? tags.filter((x) => ids.includes(x.id)) : []
}

/** Adds a tag in the first colour that is still free. A name that exists already adds nothing. */
export function addTag(tags: Tag[], name: string): Tag[] {
  if (tags.some((x) => x.name.toLowerCase() === name.toLowerCase())) return tags
  const color = TAG_COLORS.find((c) => !tags.some((x) => x.color === c)) ?? TAG_COLORS[tags.length % TAG_COLORS.length]
  return [...tags, { id: crypto.randomUUID(), name, color }]
}

/** The new value of `attrs.tags` after adding or removing one tag. */
export function toggleTag(value: unknown, id: string): string[] | undefined {
  const ids = idsOf(value)
  const next = ids.includes(id) ? ids.filter((x) => x !== id) : [...ids, id]
  return next.length ? next : undefined
}

/** Tags of a task that moves to another list: one with the same name there takes over, others wait unseen for a move back. */
export function translateTags(value: unknown, from: Tag[] = [], to: Tag[] = []): string[] {
  const same = (id: string) => {
    const name = from.find((x) => x.id === id)?.name.toLowerCase()
    return to.find((x) => x.name.toLowerCase() === name)?.id ?? id
  }
  return [...new Set(idsOf(value).map(same))]
}

const byName = (tag: Tag) => tag.name.toLowerCase()

/** The tags of several lists for the search: those with the same name become one, whose id is that name. */
export function mergeTags(lists: { tags?: Tag[] }[]): Tag[] {
  const merged = new Map<string, Tag>()
  for (const tag of lists.flatMap((l) => l.tags ?? [])) if (!merged.has(byName(tag))) merged.set(byName(tag), { ...tag, id: byName(tag) })
  return [...merged.values()].sort((a, b) => a.name.localeCompare(b.name))
}

/** Whether a task has all of these merged tags. */
export const hasTags = (task: Pick<Task, 'attrs'>, tags: Tag[] | undefined, wanted: string[]): boolean => {
  const own = tagsOf(task, tags).map(byName)
  return wanted.every((x) => own.includes(x))
}
