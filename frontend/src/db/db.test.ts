import 'fake-indexeddb/auto'
import Dexie from 'dexie'
import { expect, it } from 'vitest'
import { ListHavenDB } from './db'

it.each([6, 7, 8, 10])('an update with a new synced field pulls everything once more and keeps what waits to be sent (from version %i)', async (version) => {
  const old = new Dexie(`old${version}`)
  old.version(version).stores({ lists: 'id', tasks: 'id, listId, parentId, dueDate', outbox: '++seq, [entity+id+field]', syncMeta: 'key' })
  await old.table('syncMeta').bulkPut([{ key: 'cursor', value: 42 }, { key: 'accountId', value: 'me' }])
  await old.table('outbox').put({ entity: 'tasks', id: 't', field: 'title', value: 'A', hlc: 'h' })
  await old.table('tasks').put({ id: 't', listId: 'l', title: 'A' })
  old.close()

  const db = new ListHavenDB(`old${version}`)
  expect(await db.syncMeta.toCollection().primaryKeys()).toEqual(['accountId'])
  expect([await db.outbox.count(), (await db.tasks.get('t'))?.title]).toEqual([1, 'A'])
})
