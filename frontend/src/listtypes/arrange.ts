import { categoryFor } from '../icons/iconFor'
import type { ListType } from './listTypes'
import type { Task } from '../tasks/task'

/** The last column of a board; not a stored value, its tasks are done. */
export const DONE_COLUMN = 'done'

export interface TaskNode {
  task: Task
  /** Open and done subtasks, in their own order. */
  subtasks: Task[]
}

export interface Section {
  /** Value of the list type's `groupBy` field, or `null` for ungrouped tasks. */
  group: string | null
  tasks: TaskNode[]
}

export interface Arrangement {
  sections: Section[]
  /** Done tasks (with their subtasks), most recently done first. */
  done: TaskNode[]
}

export interface View {
  /** `own` (default) keeps the stored order; the others only change the view, never `position`. */
  sort?: 'own' | 'due' | 'title'
  /** The list's own group order (`lists.categoryOrder`); groups not in it follow in the type's order. */
  categoryOrder?: readonly string[]
  /** `false` shows one group with everything (`lists.grouped`); a board keeps its columns. */
  grouped?: boolean
}

// Fractional index keys sort by code point; localeCompare would break their order.
const byCodePoint = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
// Equal keys happen when two devices insert at the same spot offline; the id keeps the order identical everywhere.
const byPosition = (a: Task, b: Task) => byCodePoint(a.position, b.position) || byCodePoint(a.id, b.id)

// All-day tasks sort after timed tasks of the same day; undated tasks go last.
export const dueKey = (t: Task) => (t.dueDate ? `${t.dueDate}T${t.dueTime ?? '99:99'}` : '\uffff')
const byDue = (a: Task, b: Task) => (dueKey(a) < dueKey(b) ? -1 : dueKey(a) > dueKey(b) ? 1 : byPosition(a, b))

const titles = new Intl.Collator(undefined, { sensitivity: 'base' })
const byTitle = (a: Task, b: Task) => titles.compare(a.title, b.title) || byPosition(a, b)

const sorters = { own: byPosition, due: byDue, title: byTitle }

/** `options` with those named in `order` first (in that order, unknown names ignored), the rest after in their own order. */
export const orderedOptions = (options: readonly string[], order: readonly string[] = []): string[] => {
  const first = order.filter((o, i) => options.includes(o) && order.indexOf(o) === i)
  return [...first, ...options.filter((o) => !first.includes(o))]
}

/** How a list shows its tasks: grouped, sorted, subtasks under their task, done tasks apart. */
export function arrangeTasks(tasks: Task[], type: ListType, view: View = {}): Arrangement {
  const alive = tasks.filter((t) => !t.deleted)
  const ids = new Set(alive.map((t) => t.id))
  const isTop = (t: Task) => t.parentId === null || !ids.has(t.parentId)

  // One pass over the tasks instead of searching all of them per task (10,000 tasks → 100 million comparisons).
  const subtasksOf = new Map<string, Task[]>()
  for (const t of alive) {
    if (isTop(t)) continue
    const subs = subtasksOf.get(t.parentId!)
    if (subs) subs.push(t)
    else subtasksOf.set(t.parentId!, [t])
  }
  const nodes = alive
    .filter(isTop)
    .sort(sorters[view.sort ?? 'own'])
    .map((task) => ({ task, subtasks: (subtasksOf.get(task.id) ?? []).sort(byPosition) }))

  // Done in place: ticked tasks stay among the others, there is no done section.
  const inPlace = !!type.doneInPlace
  const open = nodes.filter((n) => inPlace || !n.task.done)
  const done = nodes
    .filter((n) => !inPlace && n.task.done)
    .sort((a, b) => (b.task.doneAt ?? '').localeCompare(a.task.doneAt ?? ''))

  return { sections: view.grouped === false && !type.board ? (open.length ? [{ group: null, tasks: open }] : []) : group(open, type, view.categoryOrder), done }
}

/**
 * The group a task is shown in: a value of the type's `groupBy` field, `null` without one; on a board the first column.
 * An item without a category (moved here, imported, sent by another program) gets the one its name says; '' means "none", chosen by hand.
 */
export function groupOf(task: Task, type: ListType): string | null {
  const options = type.fields.find((f) => f.key === type.groupBy)?.options ?? []
  const value = task.attrs[type.groupBy ?? ''] ?? (type.suggestions ? categoryFor(task.title, options) : undefined)
  return typeof value === 'string' && options.includes(value) ? value : type.board ? options[0] : null
}

function group(open: TaskNode[], type: ListType, categoryOrder?: readonly string[]): Section[] {
  const options = type.fields.find((f) => f.key === type.groupBy)?.options ?? []
  return [...orderedOptions(options, categoryOrder), null]
    .map((g) => ({ group: g, tasks: open.filter((n) => groupOf(n.task, type) === g) }))
    .filter((s) => s.tasks.length > 0 || (type.board && s.group !== null))
}
