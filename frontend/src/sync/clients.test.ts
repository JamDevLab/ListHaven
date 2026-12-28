import 'fake-indexeddb/auto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_USER, ListHavenDB } from '../db/db'
import { createListStore } from '../lists/listStore'
import type { Task } from '../tasks/task'
import { createTaskStore } from '../tasks/taskStore'
import { quantityFromTitle, setQuantityFromTitle } from '../settings/userSettings'
import { createBackup, importBackup } from '../backup/backup'
import { createSyncEngine, type EngineOptions, type EventSourceLike } from './engine'
import { tooFarAhead } from './hlc'
import { applyChanges, fieldKey, type FieldChange, type FieldState } from './merge'

const ACCOUNT = 'acct-1'

/**
 * In-memory server speaking the real push/pull JSON. One account; ids are the account's ids. Like the real
 * server it writes the account's `role` and the list's `memberCount`, hides lists the account is not a member
 * of, answers `?list=L` backfills and reports departures of tasks that moved away.
 */
function createFakeServer(maxPage = 1000) {
  const state: FieldState = new Map()
  const rows = new Map<string, { seq: number; change: FieldChange; list: string | null }>()
  const members = new Map<string, string>() // list id → the account's role
  let seq = 0
  let serverClock = 0
  const serverHlc = () => `${String(1_700_000_000_000 + ++serverClock).padStart(15, '0')}:00000:server`
  /** The list a change belongs to (null: the account's own scope). */
  const scopeOf = (c: FieldChange): string | null =>
    c.entity === 'lists' ? c.id : c.entity === 'tasks' ? ((c.field === 'listId' ? c.value : state.get(fieldKey({ entity: 'tasks', id: c.id, field: 'listId' }))?.value) as string) : null
  const write = (c: FieldChange, list = scopeOf(c), key = fieldKey(c)) => {
    applyChanges(state, [c])
    rows.set(key, { seq: ++seq, change: c, list })
  }
  const server = {
    pulls: 0,
    offline: false,
    unauthorized: false,
    broken: false,
    /** Refuse changes stamped over an hour ahead of the server's clock, like the real server. */
    clockCheck: false,
    now: 1_700_000_000_000,
    /** Pushes into these lists are rejected as `forbidden` (e.g. the account became a viewer). */
    forbidden: new Set<string>(),
    /** Runs while a push is being handled (the client is in the middle of a round). */
    duringPush: null as null | (() => Promise<void>),
    valueOf: (entity: string, id: string, field: string) => state.get(fieldKey({ entity, id, field }))?.value,
    /** A change made by someone else, accepted as it is. */
    write: (c: Omit<FieldChange, 'hlc'> & { hlc?: string }) => write({ ...c, hlc: c.hlc ?? serverHlc() }),
    /** The account's membership changes; `count` is the list's member count afterwards. */
    setRole(listId: string, role: string | null, count = role === 'owner' ? 1 : 2) {
      if (role) members.set(listId, role)
      else members.delete(listId)
      write({ entity: 'listMembers', id: `${listId}:${ACCOUNT}`, field: 'role', value: role, hlc: serverHlc() }, null)
      write({ entity: 'lists', id: listId, field: 'memberCount', value: count, hlc: serverHlc() }, listId)
    },
    /** Someone moved a task into a list the account cannot see. */
    moveAway(taskId: string, toList: string, hlc = serverHlc()) {
      const from = scopeOf({ entity: 'tasks', id: taskId, field: 'title', value: null, hlc: '' })
      const change = { entity: 'tasks', id: taskId, field: 'listId', value: toList, hlc }
      write(change, toList)
      rows.set(`departure:${taskId}`, { seq: ++seq, change, list: from })
    },
    fetch: async (url: string | URL | Request, init?: RequestInit): Promise<Response> => {
      if (server.offline) throw new TypeError('network down')
      if (server.broken) return new Response('{}', { status: 502 })
      if (server.unauthorized) return new Response('{}', { status: 401 })
      const u = new URL(String(url), 'http://server')
      if (u.pathname === '/api/v1/sync/push') {
        await server.duringPush?.()
        // Like the real server: a body over 2 MB fails as a whole.
        if (String(init?.body).length > 2 * 1024 * 1024) return new Response('{}', { status: 413 })
        const { changes } = JSON.parse(String(init?.body)) as { changes: FieldChange[] }
        const results = changes.map((c) => {
          if (server.clockCheck && tooFarAhead(c.hlc, server.now)) return { status: 'rejected', reason: 'hlc-too-far-ahead' }
          const list = scopeOf(c)
          if (list && server.forbidden.has(list)) return { status: 'rejected', reason: 'forbidden' }
          if (!applyChanges(state, [c]).length) return { status: 'ignored' }
          rows.set(fieldKey(c), { seq: ++seq, change: c, list })
          if (c.entity === 'lists' && !members.has(c.id)) server.setRole(c.id, 'owner')
          return { status: 'accepted' }
        })
        return Response.json({ results, now: server.now })
      }
      server.pulls++
      const since = Number(u.searchParams.get('since'))
      const limit = Math.min(Number(u.searchParams.get('limit')), maxPage)
      const only = u.searchParams.get('list')
      if (only && !members.has(only)) return new Response('{}', { status: 403 })
      const visible = (r: { list: string | null }) => (only ? r.list === only : r.list === null || members.has(r.list))
      const newer = [...rows.entries()]
        .filter(([key, r]) => r.seq > since && visible(r) && !(only && key.startsWith('departure:')))
        .map(([, r]) => r)
        .sort((a, b) => a.seq - b.seq)
      const page = newer.slice(0, limit)
      return Response.json({ changes: page.map((r) => r.change), cursor: page.at(-1)?.seq ?? since, more: newer.length > limit })
    },
  }
  return server
}

let dbCount = 0

/** A device: own database, own clock, own engine. */
function makeClient(server: ReturnType<typeof createFakeServer>, events?: () => EventSourceLike, onPulled?: EngineOptions['onPulled']) {
  const clock = { ms: 1_700_000_000_000 }
  const db = new ListHavenDB(`client-${++dbCount}`, () => clock.ms)
  const engine = createSyncEngine(db, { fetch: server.fetch as typeof fetch, now: () => clock.ms, events, onPulled })
  const client = {
    clock,
    db,
    engine,
    lists: createListStore(db, { userId: LOCAL_USER }),
    tasks: createTaskStore(db, { userId: LOCAL_USER, now: () => '2026-01-01T10:00:00.000Z' }),
    sync: async () => {
      await engine.syncNow()
    },
  }
  return client
}
type Client = ReturnType<typeof makeClient>
const clients: Client[] = []

async function signedInClient(server: ReturnType<typeof createFakeServer>, events?: () => EventSourceLike, onPulled?: EngineOptions['onPulled']): Promise<Client> {
  const client = makeClient(server, events, onPulled)
  clients.push(client)
  await client.engine.start(ACCOUNT)
  await client.sync() // joins the round that start() began
  return client
}

let server: ReturnType<typeof createFakeServer>
beforeEach(() => {
  server = createFakeServer()
})
afterEach(() => {
  clients.splice(0).forEach((c) => c.engine.stop())
})

const everything = async (c: Client) => ({
  lists: await c.db.lists.toArray(),
  members: await c.db.listMembers.toArray(),
  tasks: await c.db.tasks.toArray(),
  stars: await c.db.taskStars.toArray(),
})

describe('two clients converge', () => {
  it('the user settings row syncs under the account id and is local on the other device', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    await setQuantityFromTitle(a.db, false)
    await a.sync()
    await b.sync()
    expect(server.valueOf('userSettings', ACCOUNT, 'quantityFromTitle')).toBe(false)
    expect(await b.db.userSettings.toArray()).toEqual([{ id: LOCAL_USER, quantityFromTitle: false }])
    expect(await quantityFromTitle(b.db)).toBe(false)
  })

  it('the tags of a list and of its tasks sync', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Work', listType: 'todo' })
    const tags = [{ id: 'b', name: 'Bug', color: 'red' as const }]
    await a.lists.changeTags(list.id, () => tags)
    const t = await a.tasks.add(list.id, { title: 'Crash', attrs: { tags: ['b'] } })
    await a.sync()
    await b.sync()
    expect((await b.db.lists.get(list.id))!.tags).toEqual(tags)
    expect((await b.db.tasks.get(t.id))!.attrs).toEqual({ tags: ['b'] })
    await b.lists.changeTags(list.id, () => [])
    await b.sync()
    await a.sync()
    expect('tags' in (await a.db.lists.get(list.id))!).toBe(false)
  })

  it('the assignee is stored under the account id and is `local` on the own devices', async () => {
    const [a, b] = [await signedInClient(server), await signedInClient(server)]
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const t = await a.tasks.add(list.id, { title: 'Bins', attrs: { assignee: LOCAL_USER } })
    await a.sync()
    await b.sync()
    expect(server.valueOf('tasks', t.id, 'attrs.assignee')).toBe(ACCOUNT)
    expect((await b.db.tasks.get(t.id))!.attrs).toEqual({ assignee: LOCAL_USER })
    await b.tasks.update(t.id, { attrs: {} })
    await b.sync()
    await a.sync()
    expect((await a.db.tasks.get(t.id))!.attrs).toEqual({})
  })

  it('after a pull it names the tasks with a new date or assignee as they were', async () => {
    const seen: unknown[][] = []
    const a = await signedInClient(server, undefined, async ({ before }) => void (before.size && seen.push([...before.values()].map((x) => [x.title, x.dueDate]))))
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const t = await a.tasks.add(list.id, { title: 'Bins', dueDate: '2026-11-26' })
    await a.sync()
    server.write({ entity: 'tasks', id: t.id, field: 'title', value: 'New' })
    await a.sync()
    expect(seen).toEqual([])
    server.write({ entity: 'tasks', id: t.id, field: 'dueDate', value: '2026-11-28' })
    await a.sync()
    expect(seen).toEqual([[['New', '2026-11-26']]])
  })

  it('a recurring tick and the reminder sync, the reminder under the compound account id', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const t = await a.tasks.add(list.id, { title: 'Plants', dueDate: '2026-11-26' })
    await a.tasks.update(t.id, { rrule: 'FREQ=DAILY' })
    await a.tasks.setReminder(t.id, 5000)
    await a.tasks.setDone(t.id, true)
    await a.sync()
    await b.sync()
    expect(server.valueOf('reminders', `${t.id}:acct-1`, 'remindAt')).toBe(5000 + 864e5)
    expect(server.valueOf('tasks', t.id, 'lastDoneBy')).toBe('acct-1')
    expect(await b.db.tasks.get(t.id)).toMatchObject({ rrule: 'FREQ=DAILY', dueDate: '2026-11-27', done: false, lastDoneBy: 'local' })
    expect(await b.tasks.reminders()).toEqual([{ taskId: t.id, userId: 'local', remindAt: 5000 + 864e5, deleted: false }])
  })

  it('a new list and tasks appear on the other device with correct key fields', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'shopping' })
    const milk = await a.tasks.add(list.id, { title: 'Milk', attrs: { quantity: 2, unit: 'l' } })
    await a.tasks.setDone(milk.id, true)
    await a.tasks.setStar(milk.id, true)
    await a.sync()
    await b.sync()

    expect(server.valueOf('tasks', milk.id, 'doneBy')).toBe('acct-1')
    expect(await b.db.listMembers.get([list.id, 'local'])).toMatchObject({ listId: list.id, userId: 'local', role: 'owner', sortKey: 'a0' })
    expect(await b.db.tasks.get(milk.id)).toEqual({
      id: milk.id,
      listId: list.id,
      parentId: null,
      title: 'Milk',
      done: true,
      doneAt: '2026-01-01T10:00:00.000Z',
      doneBy: 'local',
      createdBy: 'local',
      createdAt: '2026-01-01T10:00:00.000Z',
      position: 'a0',
      attrs: { quantity: 2, unit: 'l' },
    })
    expect(await b.db.taskStars.get([milk.id, 'local'])).toEqual({ taskId: milk.id, userId: 'local', starredAt: '2026-01-01T10:00:00.000Z', deleted: false })
    expect(await everything(b)).toEqual(await everything(a))
    expect(a.engine.status).toBe('synced')
  })

  it('offline edits of the same field end equal on both devices', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const task = await a.tasks.add(list.id, { title: 'Start' })
    await a.sync()
    await b.sync()

    server.offline = true
    a.clock.ms += 1000
    await a.tasks.update(task.id, { title: 'From A' })
    b.clock.ms += 2000
    await b.tasks.update(task.id, { title: 'From B' })
    await a.sync()
    expect(a.engine.status).toBe('offline')
    expect(await a.db.outbox.count()).toBe(1)

    server.offline = false
    await a.sync()
    await b.sync()
    await a.sync()
    expect((await a.db.tasks.get(task.id))!.title).toBe('From B')
    expect((await b.db.tasks.get(task.id))!.title).toBe('From B')
    expect(await a.db.outbox.count()).toBe(0)
    expect(a.engine.status).toBe('synced')
  })

  it('pulls over several pages', async () => {
    server = createFakeServer(10)
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    for (const title of ['1', '2', '3', '4', '5']) await a.tasks.add(list.id, { title })
    await a.sync()
    server.pulls = 0
    await b.sync()
    // 5 list fields + 5 member fields + role + memberCount + 5 tasks x 7 fields = 47 changes, 10 per page
    expect(server.pulls).toBe(5)
    expect((await b.db.syncMeta.get('cursor'))!.value).toBe(47)
    expect((await b.tasks.tasksOf(list.id)).map((t) => t.title).sort()).toEqual(['1', '2', '3', '4', '5'])
  })

  it('keeps an entry written during a round for the next round', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const task = await a.tasks.add(list.id, { title: 'one' })
    server.duringPush = async () => {
      server.duringPush = null
      a.clock.ms += 1000
      await a.tasks.update(task.id, { title: 'late' })
    }
    await a.sync()
    expect(await a.db.outbox.count()).toBe(1)
    expect((await a.db.tasks.get(task.id))!.title).toBe('late') // the pull did not overwrite the pending change
    expect(server.valueOf('tasks', task.id, 'title')).toBe('one')

    await a.sync()
    await b.sync()
    expect(await a.db.outbox.count()).toBe(0)
    expect((await b.db.tasks.get(task.id))!.title).toBe('late')
  })

  it('one background round loads the changes of another device and says how it went', async () => {
    const [pc, phone] = [await signedInClient(server), await signedInClient(server)]
    phone.engine.stop() // the app is closed
    const list = await pc.lists.create({ name: 'Home', listType: 'todo' })
    const task = await pc.tasks.add(list.id, { title: 'Call' })
    await pc.tasks.setReminder(task.id, 1_700_000_900_000)
    await pc.sync()

    expect(await phone.engine.once()).toBe('synced')
    expect((await phone.tasks.reminders()).map((r) => [r.taskId, r.remindAt])).toEqual([[task.id, 1_700_000_900_000]])
    server.offline = true
    expect(await phone.engine.once()).toBe('offline')
    server.offline = false
    server.unauthorized = true
    expect(await phone.engine.once()).toBe('signedOut')
  })

  it('stops syncing on 401 and reports signed out', async () => {
    const a = await signedInClient(server)
    server.unauthorized = true
    await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.sync()
    expect(a.engine.status).toBe('signedOut')
    server.unauthorized = false
    server.pulls = 0
    await a.sync()
    expect(server.pulls).toBe(0)
    expect(await a.db.outbox.count()).toBe(10)
  })
})

describe('trouble', () => {
  it('a device two hours ahead loses nothing, and keeps working after its clock is set right', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    server.clockCheck = true
    a.clock.ms += 2 * 3600_000
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.lists.rename(list.id, 'House')
    await a.sync()
    expect([a.engine.status, await a.db.outbox.count()]).toEqual(['synced', 0])
    await b.sync()
    await b.lists.rename(list.id, 'From B')
    await b.sync()
    await a.sync()
    expect((await a.db.lists.get(list.id))!.name).toBe('From B') // the stamps are the server's time, so a later change wins
    a.clock.ms -= 2 * 3600_000 - 60_000
    server.now += 60_000
    await a.lists.rename(list.id, 'Again')
    await a.sync()
    expect(server.valueOf('lists', list.id, 'name')).toBe('Again')
  })

  it('tells a server error from being offline', async () => {
    const a = await signedInClient(server)
    server.broken = true
    await a.sync()
    expect(a.engine.status).toBe('error')
    server.broken = false
    server.offline = true
    await a.sync()
    expect(a.engine.status).toBe('offline')
  })
})

describe('last successful sync', () => {
  it('is the time of the last round without error, and published with the status', async () => {
    const a = await signedInClient(server)
    expect(a.engine.lastSync).toBe(1_700_000_000_000)
    const seen: (number | null)[] = []
    a.engine.subscribe((_status, lastSync) => seen.push(lastSync))
    a.clock.ms = 1_700_000_005_000
    server.offline = true
    await a.sync()
    expect(a.engine.lastSync).toBe(1_700_000_000_000) // the failed round does not count
    server.offline = false
    await a.sync()
    expect(a.engine.lastSync).toBe(1_700_000_005_000)
    expect(seen.at(-1)).toBe(1_700_000_005_000)
  })
})

describe('large pushes', () => {
  it('splits the outbox by size so no request exceeds the server limit', async () => {
    const a = await signedInClient(server)
    const list = await a.lists.create({ name: 'Notes', listType: 'todo' })
    const note = 'x'.repeat(90 * 1024)
    for (let i = 0; i < 30; i++) {
      const t = await a.tasks.add(list.id, { title: `T${i}` })
      await a.tasks.update(t.id, { note })
    }
    await a.sync()
    expect(a.engine.status).toBe('synced')
    expect(await a.db.outbox.count()).toBe(0)
  })
})

describe('membership', () => {
  it('a list created on this account reaches the other device as owner, with its member count', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.sync()
    await b.sync()
    expect(await b.db.listMembers.get([list.id, 'local'])).toMatchObject({ role: 'owner' })
    expect(await b.db.lists.get(list.id)).toMatchObject({ memberCount: 1 })
    expect(await a.db.outbox.count()).toBe(0) // role and memberCount are never sent back
  })

  it('a member row whose role is not known yet is read-only (viewer)', async () => {
    const a = await signedInClient(server)
    server.write({ entity: 'listMembers', id: `L1:${ACCOUNT}`, field: 'sortKey', value: 'a5' })
    await a.sync()
    expect(await a.db.listMembers.get(['L1', 'local'])).toMatchObject({ role: 'viewer', sortKey: 'a5' })
  })

  it('joining a list loads everything it already had, not only what changed since the cursor', async () => {
    const a = await signedInClient(server)
    // Someone else's list, written before this device's cursor and hidden until it becomes a member.
    server.write({ entity: 'lists', id: 'shared', field: 'name', value: 'Family' })
    server.write({ entity: 'lists', id: 'shared', field: 'listType', value: 'shopping' })
    server.write({ entity: 'tasks', id: 't1', field: 'listId', value: 'shared' })
    server.write({ entity: 'tasks', id: 't1', field: 'title', value: 'Bread' })
    server.write({ entity: 'listGroups', id: 'g1', field: 'name', value: 'Mine' }) // visible: moves the cursor past them
    await a.sync()
    expect((await a.db.syncMeta.get('cursor'))!.value).toBe(5)
    expect(await a.db.lists.get('shared')).toBeUndefined()

    server.setRole('shared', 'editor')
    await a.sync()
    expect(await a.db.lists.get('shared')).toMatchObject({ name: 'Family', listType: 'shopping', memberCount: 2 })
    expect(await a.db.listMembers.get(['shared', 'local'])).toMatchObject({ role: 'editor' })
    expect((await a.tasks.tasksOf('shared')).map((t) => t.title)).toEqual(['Bread'])
    expect(await a.db.syncMeta.get('backfill:shared')).toBeUndefined()
  })

  it('a removed membership takes the list, its tasks and their stars off the device', async () => {
    const a = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const task = await a.tasks.add(list.id, { title: 'Milk' })
    await a.tasks.setStar(task.id, true)
    const other = await a.lists.create({ name: 'Keep', listType: 'todo' })
    await a.sync()

    server.setRole(list.id, null)
    await a.sync()
    expect(await a.db.lists.get(list.id)).toBeUndefined()
    expect(await a.db.listMembers.get([list.id, 'local'])).toBeUndefined()
    expect(await a.db.tasks.get(task.id)).toBeUndefined()
    expect(await a.db.taskStars.get([task.id, 'local'])).toBeUndefined()
    expect(await a.db.lists.get(other.id)).toBeDefined()
    expect(await a.db.outbox.count()).toBe(0)
  })

  it('a task moved into a list this device cannot see disappears from it', async () => {
    const a = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const stays = await a.tasks.add(list.id, { title: 'Stays' })
    const goes = await a.tasks.add(list.id, { title: 'Goes' })
    await a.sync()
    server.moveAway(goes.id, 'elsewhere')
    await a.sync()
    expect((await a.tasks.tasksOf(list.id)).map((t) => t.id)).toEqual([stays.id])
    expect(await a.db.tasks.get(goes.id)).toBeUndefined()
  })

  it('a task the server removed for good disappears, although the change carries the oldest possible time', async () => {
    const a = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const gone = await a.tasks.add(list.id, { title: 'Deleted long ago' })
    await a.sync()
    server.moveAway(gone.id, '-', '000000000000000:00000:server')
    await a.sync()
    expect(await a.db.tasks.get(gone.id)).toBeUndefined()
    expect(await a.db.outbox.count()).toBe(0)
  })

  it('a task moved to another list arrives there with its subtask, and the undo too', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const from = await a.lists.create({ name: 'From', listType: 'todo' })
    const to = await a.lists.create({ name: 'To', listType: 'todo' })
    const task = await a.tasks.add(from.id, { title: 'Task' })
    await a.tasks.add(from.id, { title: 'Sub', parentId: task.id })
    await a.sync()
    await b.sync()

    const undo = await a.tasks.moveToList([task.id], to.id)
    await a.sync()
    await b.sync()
    expect([await b.tasks.tasksOf(from.id), await b.tasks.tasksOf(to.id)].map((l) => l.map((t) => t.title).sort())).toEqual([[], ['Sub', 'Task']])

    await undo()
    await a.sync()
    await b.sync()
    expect((await b.tasks.tasksOf(from.id)).map((t) => t.title).sort()).toEqual(['Sub', 'Task'])
  })

  it('a deleted list restored from a backup reaches the other device', async () => {
    const a = await signedInClient(server)
    const b = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const task = await a.tasks.add(list.id, { title: 'Task' })
    await a.tasks.add(list.id, { title: 'Sub', parentId: task.id })
    const backup = await createBackup(a.db)
    await a.lists.remove(list.id)
    await a.sync()

    const [restored] = await importBackup(a.db, backup)
    await a.sync()
    await b.sync()
    expect((await b.lists.all()).map((e) => [e.list.name, e.member.role])).toEqual([['Home', 'owner']])
    expect((await b.tasks.tasksOf(restored)).map((x) => x.title).sort()).toEqual(['Sub', 'Task'])
  })

  it('a rejected change is repaired: the list is loaded again with the server\'s values', async () => {
    const a = await signedInClient(server)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    const task = await a.tasks.add(list.id, { title: 'Original' })
    await a.sync()
    server.forbidden.add(list.id) // e.g. demoted to viewer while offline
    a.clock.ms += 1000
    await a.tasks.update(task.id, { title: 'Not allowed' })
    await a.sync()
    expect((await a.db.tasks.get(task.id))!.title).toBe('Original')
    expect(await a.db.outbox.count()).toBe(0)
  })
})

/** Stands in for the server's event stream: the test fires `open` and `changed` itself. */
class FakeEvents extends EventTarget implements EventSourceLike {
  readyState = 1
  close() {
    this.readyState = 2
  }
}

describe('live sync', () => {
  it('a "changed" event from the server starts a sync round', async () => {
    const stream = new FakeEvents()
    const a = await signedInClient(server)
    const b = await signedInClient(server, () => stream)
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.sync()
    expect(await b.db.lists.get(list.id)).toBeUndefined()
    stream.dispatchEvent(new Event('changed'))
    await vi.waitFor(async () => expect(await b.db.lists.get(list.id)).toMatchObject({ name: 'Home' }))
  })

  it('pushes a local change within 300 ms while the event stream is open', async () => {
    const stream = new FakeEvents()
    const a = await signedInClient(server, () => stream)
    stream.dispatchEvent(new Event('open'))
    await a.lists.create({ name: 'Home', listType: 'todo' })
    expect(await a.db.outbox.count()).toBeGreaterThan(0)
    await vi.waitFor(async () => expect(await a.db.outbox.count()).toBe(0), { timeout: 700, interval: 50 })
  })

  it('closes the stream when the account signs out of the engine', async () => {
    const stream = new FakeEvents()
    const a = await signedInClient(server, () => stream)
    a.engine.stop()
    expect(stream.readyState).toBe(2)
  })
})
