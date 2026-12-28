// Shared lists that show only this user's tasks. Kept until the app closes: a filter forgotten for days hides tasks.
import { SvelteSet } from 'svelte/reactivity'
import { LOCAL_USER } from '../db/db'
import { assigneeOf } from '../tasks/reminders'
import type { Task } from '../tasks/task'

export const mineOnly = new SvelteSet<string>()

/** My tasks with their subtasks, and the parents of my subtasks. */
export function mineOf(tasks: Task[]): Task[] {
  const mine = tasks.filter((t) => assigneeOf(t) === LOCAL_USER)
  const ids = new Set(mine.map((t) => t.id))
  const parents = new Set(mine.map((t) => t.parentId))
  return tasks.filter((t) => ids.has(t.id) || parents.has(t.id) || ids.has(t.parentId ?? ''))
}
