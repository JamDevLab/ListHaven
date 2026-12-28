import { expect, it } from 'vitest'
import type { Task } from '../tasks/task'
import { mineOf } from './mineOnly.svelte'

const task = (id: string, assignee?: string, parentId?: string) => ({ id, parentId, attrs: assignee ? { assignee } : {} }) as unknown as Task

it('keeps my tasks with all their subtasks, and the parent of a subtask of mine', () => {
  const tasks = [
    task('mine', 'local'), task('mine-sub', undefined, 'mine'),
    task('hers', 'mia'), task('hers-sub', 'local', 'hers'), task('hers-other', undefined, 'hers'),
    task('nobody'),
  ]
  expect(mineOf(tasks).map((t) => t.id)).toEqual(['mine', 'mine-sub', 'hers', 'hers-sub'])
})
