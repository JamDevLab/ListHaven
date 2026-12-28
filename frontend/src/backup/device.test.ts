import 'fake-indexeddb/auto'
import { expect, it, vi } from 'vitest'
import { ListHavenDB, LOCAL_USER } from '../db/db'
import { createListStore } from '../lists/listStore'
import { createTaskStore } from '../tasks/taskStore'
import { dailyBackup, type BackupPlugin, type BackupStatus } from './device'

it('writes one backup a day into the chosen folder, and never an empty one', async () => {
  const db = new ListHavenDB('daily')
  const status: BackupStatus = {}
  const writeDaily = vi.fn(async (_file: { name: string; data: string; keep: number }) => {})
  const plugin = { status: async () => status, writeDaily } as unknown as BackupPlugin
  const run = (at: string, force = false) => dailyBackup(db, plugin, new Date(at), force)
  const list = await createListStore(db, { userId: LOCAL_USER }).create({ name: 'L', listType: 'todo' })

  status.folder = 'Backups'
  await run('2026-12-26T09:00')
  expect(writeDaily).not.toHaveBeenCalled() // no task yet

  await createTaskStore(db, { userId: LOCAL_USER }).add(list.id, { title: 'A' })
  await run('2026-12-26T09:00')
  expect(writeDaily).toHaveBeenLastCalledWith({ name: 'listhaven-2026-12-26.json', data: expect.stringContaining('"title":"A"'), keep: 7 })

  status.last = new Date('2026-12-26T09:00').getTime()
  await run('2026-12-26T23:59')
  expect(writeDaily).toHaveBeenCalledTimes(1)
  await run('2026-12-26T23:59', true)
  await run('2026-12-27T00:01')
  expect(writeDaily).toHaveBeenCalledTimes(3)

  delete status.folder
  await run('2026-12-28T09:00')
  expect(writeDaily).toHaveBeenCalledTimes(3)
})
