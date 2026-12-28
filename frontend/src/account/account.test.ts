import 'fake-indexeddb/auto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { LOCAL_USER, ListHavenDB } from '../db/db'
import { createListStore } from '../lists/listStore'
import { createSyncEngine } from '../sync/engine'
import type { FieldChange } from '../sync/merge'
import { createTaskStore } from '../tasks/taskStore'
import { createAccount, mustSignIn } from './account'
import { createAccountApi, NoServer, type Me } from './api'

const anna: Me = { id: 'u1', handle: 'anna', displayName: 'Anna', isAdmin: false }
const ben: Me = { id: 'u2', handle: 'ben', displayName: 'Ben', isAdmin: false }
const json = (body: unknown, status = 200) => Response.json(body, { status })

/** Fake server for the account and sync endpoints. */
function makeServer() {
  const server = {
    oidc: [] as Record<string, string>[], // bodies of the OpenID Connect calls
    me: null as Me | null, // who the session cookie belongs to
    setupNeeded: false,
    requireLogin: false,
    locked: false,
    offline: false,
    html: false, // like `vite preview` without a backend: every path answers index.html
    logouts: 0,
    pushed: [] as FieldChange[],
    toPull: [] as FieldChange[],
    fetch: (async (url: string | URL | Request, init?: RequestInit) => {
      if (server.offline) throw new TypeError('network down')
      if (server.html) return new Response('<!doctype html>', { headers: { 'content-type': 'text/html' } })
      const u = new URL(String(url), 'http://server')
      if (u.pathname === '/api/v1/auth/setup') return json({ needed: server.setupNeeded, requireLogin: server.requireLogin })
      if (u.pathname === '/api/v1/auth/logout') {
        server.logouts++
        return new Response(null, { status: 204 })
      }
      if (u.pathname.startsWith('/api/v1/auth/oidc/')) {
        server.oidc.push(JSON.parse(String(init?.body)))
        return u.pathname.endsWith('/start') ? json({ url: 'https://id.example.org/auth' }) : server.me ? json(server.me) : json({ detail: 'not linked' }, 409)
      }
      if (u.pathname === '/api/v1/auth/login' && server.locked) return json({ detail: 'account locked' }, 403)
      if (u.pathname === '/api/v1/auth/login') return server.me ? json(server.me) : json({ detail: 'invalid handle or password' }, 401)
      if (!server.me) return json({ detail: 'not signed in' }, 401)
      if (u.pathname === '/api/v1/me') return json(server.me)
      if (u.pathname === '/api/v1/lists/L1/members') return json([{ userId: anna.id, handle: 'anna', displayName: 'Anna', role: 'owner' }])
      if (u.pathname === '/api/v1/sync/push') {
        const { changes } = JSON.parse(String(init?.body)) as { changes: FieldChange[] }
        server.pushed.push(...changes)
        return json({ results: changes.map(() => ({ status: 'accepted' })) })
      }
      const since = Number(u.searchParams.get('since'))
      return json({ changes: server.toPull.slice(since), cursor: server.toPull.length, more: false })
    }) as typeof fetch,
  }
  return server
}

let dbCount = 0
const open: { stop: () => void }[] = []

function makeApp() {
  const server = makeServer()
  const db = new ListHavenDB(`account-${++dbCount}`)
  const sync = createSyncEngine(db, { fetch: server.fetch })
  open.push(sync)
  const confirm = vi.fn(async (_q: unknown) => true)
  const reload = vi.fn()
  const seed = vi.fn(async () => {
    await lists.create({ name: 'Seeded', listType: 'todo' })
  })
  const account = createAccount({ db, sync, api: createAccountApi(server.fetch), confirm, reload, seed })
  const lists = createListStore(db, { userId: LOCAL_USER })
  const tasks = createTaskStore(db, { userId: LOCAL_USER })
  return { server, db, sync, account, confirm, reload, seed, lists, tasks }
}
type App = ReturnType<typeof makeApp>

afterEach(() => open.splice(0).forEach((e) => e.stop()))

const storedAccount = async (a: App) => (await a.db.syncMeta.get('accountId'))?.value
const listNames = async (a: App) => (await a.db.lists.toArray()).map((l) => l.name).sort()

/** A device that is signed in as `me` with changes that were never sent (recording on, engine off). */
async function withUnsentChanges(a: App, me: Me) {
  await a.db.recorder.enable(me.id)
  const list = await a.lists.create({ name: 'Home', listType: 'todo' })
  await a.tasks.add(list.id, { title: 'Milk' })
  a.db.recorder.disable()
}

describe('api', () => {
  it('treats a non-JSON answer as no server', async () => {
    const server = makeServer()
    server.html = true
    await expect(createAccountApi(server.fetch).serverInfo()).rejects.toBeInstanceOf(NoServer)
  })

  it('treats a network error and an unexpected status as no server', async () => {
    const down = createAccountApi(async () => {
      throw new TypeError('network down')
    })
    await expect(down.me()).rejects.toBeInstanceOf(NoServer)
    const broken = createAccountApi(async () => new Response('{}', { status: 502 }))
    await expect(broken.me()).rejects.toBeInstanceOf(NoServer)
  })
})

describe('start with a stored account', () => {
  it('online: the engine runs and the state is signed in', async () => {
    const a = makeApp()
    await a.db.syncMeta.put({ key: 'accountId', value: 'u1' })
    a.server.me = anna
    await a.account.startUp()
    expect(a.account.state).toEqual({ kind: 'signedIn', me: anna })
    expect(a.sync.status).not.toBeNull()
    expect(a.confirm).not.toHaveBeenCalled()
  })

  it('an account that never had lists (the app closed before seeding) gets its start list once', async () => {
    const a = makeApp()
    await a.db.syncMeta.put({ key: 'accountId', value: 'u1' })
    a.server.me = anna
    await a.account.startUp()
    expect(await listNames(a)).toEqual(['Seeded'])
    await a.account.startUp()
    expect(a.seed).toHaveBeenCalledTimes(1)
  })

  it('app: another server address does not get the sign-in of the old one', async () => {
    const a = makeApp()
    await a.db.syncMeta.bulkPut([{ key: 'server', value: 'https://lists.example.org' }, { key: 'token', value: 'secret' }])
    const token = async () => (await a.db.syncMeta.get('token'))?.value
    await a.account.setServer('https://lists.example.org/sub')
    expect(await token()).toBe('secret')
    await a.account.setServer('https://lists.exmaple.org')
    expect(await token()).toBeUndefined()
  })

  it('offline: the engine runs anyway, the state is no server and data stays', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    a.server.offline = true
    await a.account.startUp()
    expect(a.account.state).toEqual({ kind: 'noServer' })
    await a.sync.syncNow() // joins the round that start() began
    expect(a.sync.status).toBe('offline')
    expect(await listNames(a)).toEqual(['Home'])
  })

  it('401 from a server without accounts (new database): offers the setup, local data stays', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    a.server.setupNeeded = true
    await a.account.startUp()
    expect(a.account.state).toEqual({ kind: 'setup' })
    expect(await listNames(a)).toEqual(['Home'])
    expect(await storedAccount(a)).toBe('u1')
  })

  it('401: signed out, local data stays and the account stays stored', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    await a.account.startUp() // server.me is null: 401
    expect(a.account.state).toEqual({ kind: 'signedOut' })
    expect(await listNames(a)).toEqual(['Home'])
    expect(await storedAccount(a)).toBe('u1')
    expect(await a.db.outbox.count()).toBe(17)
  })

  it('does not start an engine without a stored account', async () => {
    const a = makeApp()
    a.server.setupNeeded = true
    await a.account.startUp()
    expect(a.account.state).toEqual({ kind: 'setup' })
    expect(a.sync.status).toBeNull()
  })

  it('no server: local mode', async () => {
    const a = makeApp()
    a.server.html = true
    await a.account.startUp()
    expect(a.account.state).toEqual({ kind: 'noServer' })
  })
})

describe('after signing in', () => {
  it('1. the same account: keeps everything and asks nothing', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    a.server.me = anna
    expect(await a.account.login({ handle: 'anna', password: 'secret123' })).toBeNull()
    expect(a.confirm).not.toHaveBeenCalled()
    expect(a.account.state).toEqual({ kind: 'signedIn', me: anna })
    expect(await listNames(a)).toEqual(['Home'])
    await a.sync.syncNow()
    expect(a.server.pushed.map((c) => c.field)).toContain('title') // the unsent changes go out
  })

  it('2. another account, cancelled: signs out again, nothing is removed', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    a.server.me = ben
    a.confirm.mockResolvedValue(false)
    expect(await a.account.login({ handle: 'ben', password: 'secret123' })).toBeNull()
    expect(a.confirm).toHaveBeenCalledTimes(1)
    expect(a.server.logouts).toBe(1)
    expect(a.account.state).toEqual({ kind: 'signedOut' })
    expect(await storedAccount(a)).toBe('u1')
    expect(await listNames(a)).toEqual(['Home'])
    expect(await a.db.outbox.count()).toBe(17)
  })

  it('2. another account, confirmed: the old data is removed and not sent', async () => {
    const a = makeApp()
    await withUnsentChanges(a, anna)
    a.server.me = ben
    await a.account.login({ handle: 'ben', password: 'secret123' })
    expect(a.confirm).toHaveBeenCalledTimes(1) // only the question about the other account
    expect(a.account.state).toEqual({ kind: 'signedIn', me: ben })
    expect(await storedAccount(a)).toBe('u2')
    expect(await a.db.tasks.count()).toBe(0)
    expect(await listNames(a)).toEqual(['Seeded']) // then like a new account
    expect(a.server.pushed.map((c) => c.value)).not.toContain('Milk')
  })

  it('3. no tasks: the start list is dropped and the account brings its own', async () => {
    const a = makeApp()
    await a.lists.create({ name: 'Tasks', listType: 'todo' })
    a.server.me = anna
    a.server.toPull = [{ entity: 'lists', id: 'L1', field: 'name', value: 'From server', hlc: '000000000000001:00000:srv' }]
    await a.account.login({ handle: 'anna', password: 'secret123' })
    expect(a.confirm).not.toHaveBeenCalled()
    expect(a.seed).not.toHaveBeenCalled()
    expect(await listNames(a)).toEqual(['From server'])
    expect(await storedAccount(a)).toBe('u1')
  })

  it('3. own lists without tasks are asked about, not dropped', async () => {
    const a = makeApp()
    await a.lists.create({ name: 'Tasks', listType: 'todo' })
    await a.lists.create({ name: 'Camping', listType: 'packing' })
    a.server.me = anna
    await a.account.login({ handle: 'anna', password: 'secret123' })
    expect(a.confirm).toHaveBeenCalledTimes(1)
    expect(await listNames(a)).toEqual(['Camping', 'Tasks'])
  })

  it('3. no tasks and an empty account: seeds once and sends the start list', async () => {
    const a = makeApp()
    await a.lists.create({ name: 'Tasks', listType: 'todo' })
    a.server.me = anna
    await a.account.login({ handle: 'anna', password: 'secret123' })
    expect(a.seed).toHaveBeenCalledTimes(1)
    expect(await listNames(a)).toEqual(['Seeded'])
    await a.sync.syncNow()
    expect(a.server.pushed.find((c) => c.entity === 'lists' && c.field === 'name')?.value).toBe('Seeded')
  })

  it('4. tasks exist, confirmed: everything is queued and sent', async () => {
    const a = makeApp()
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.tasks.add(list.id, { title: 'Milk' })
    await a.tasks.add(list.id, { title: 'Eggs' })
    a.server.me = anna
    await a.account.login({ handle: 'anna', password: 'secret123' })
    expect(a.confirm).toHaveBeenCalledTimes(1)
    expect(await storedAccount(a)).toBe('u1')
    await a.sync.syncNow()
    expect(a.server.pushed.filter((c) => c.entity === 'tasks' && c.field === 'title').map((c) => c.value).sort()).toEqual(['Eggs', 'Milk'])
    expect(a.server.pushed.find((c) => c.entity === 'lists' && c.field === 'name')?.value).toBe('Home')
    expect(a.account.state).toEqual({ kind: 'signedIn', me: anna })
  })

  it('4. tasks exist, cancelled: signs out again and nothing changes', async () => {
    const a = makeApp()
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.tasks.add(list.id, { title: 'Milk' })
    a.server.me = anna
    a.confirm.mockResolvedValue(false)
    await a.account.login({ handle: 'anna', password: 'secret123' })
    expect(a.server.logouts).toBe(1)
    expect(a.account.state).toEqual({ kind: 'signedOut' })
    expect(await storedAccount(a)).toBeUndefined()
    expect(await a.db.outbox.count()).toBe(0)
    expect(a.sync.status).toBeNull()
    expect(await a.db.tasks.count()).toBe(1)
  })

  it('says that the account is locked', async () => {
    const a = makeApp()
    a.server.locked = true
    expect(await a.account.login({ handle: 'anna', password: 'secret123' })).toBe('locked')
  })

  it('shows what went wrong next to the form', async () => {
    const a = makeApp()
    expect(await a.account.login({ handle: 'anna', password: 'wrong' })).toBe('wrongPassword')
    a.server.offline = true
    expect(await a.account.login({ handle: 'anna', password: 'wrong' })).toBe('network')
  })
})

describe('sign out', () => {
  async function signedIn() {
    const a = makeApp()
    const list = await a.lists.create({ name: 'Home', listType: 'todo' })
    await a.tasks.add(list.id, { title: 'Milk' })
    a.server.me = anna
    await a.account.login({ handle: 'anna', password: 'secret123' })
    await a.sync.syncNow()
    a.confirm.mockClear()
    return a
  }

  it('sends the changes first, then removes the data and keeps only the origin', async () => {
    const a = await signedIn()
    await a.tasks.add((await a.db.lists.toCollection().first())!.id, { title: 'Eggs' })
    const origin = (await a.db.syncMeta.get('origin'))?.value
    await a.account.signOut()
    expect(a.confirm).not.toHaveBeenCalled()
    expect(a.server.pushed.map((c) => c.value)).toContain('Eggs')
    expect(a.server.logouts).toBe(1)
    expect(a.sync.status).toBeNull()
    expect(a.reload).toHaveBeenCalledTimes(1)
    expect(await a.db.lists.count()).toBe(0)
    expect(await a.db.tasks.count()).toBe(0)
    expect(await a.db.listMembers.count()).toBe(0)
    expect(await a.db.outbox.count()).toBe(0) // clearing was not recorded
    expect(await a.db.syncMeta.toArray()).toEqual([{ key: 'origin', value: origin }])
  })

  it('warns when changes could not be sent; cancel keeps everything', async () => {
    const a = await signedIn()
    a.server.offline = true
    await a.tasks.add((await a.db.lists.toCollection().first())!.id, { title: 'Eggs' })
    a.confirm.mockResolvedValue(false)
    await a.account.signOut()
    expect(a.confirm).toHaveBeenCalledTimes(1)
    expect(a.reload).not.toHaveBeenCalled()
    expect(await a.db.tasks.count()).toBe(2)
    expect(await storedAccount(a)).toBe('u1')

    a.confirm.mockResolvedValue(true)
    await a.account.signOut() // still offline: the logout request fails and is ignored
    expect(a.reload).toHaveBeenCalledTimes(1)
    expect(await a.db.tasks.count()).toBe(0)
    expect(await a.db.outbox.count()).toBe(0)
    expect(await storedAccount(a)).toBeUndefined()
  })
})

describe('a server that requires signing in', () => {
  it('gates the app until signed in, except a stored account that is offline', () => {
    const gate = (kind: 'loading' | 'noServer' | 'setup' | 'signedOut', hasAccount: boolean) => mustSignIn({ kind }, true, hasAccount)
    expect([gate('setup', false), gate('signedOut', false), gate('signedOut', true)]).toEqual([true, true, true])
    expect([gate('loading', false), gate('noServer', false)]).toEqual([true, true])
    expect([gate('loading', true), gate('noServer', true)]).toEqual([false, false])
    expect(mustSignIn({ kind: 'signedIn', me: anna }, true, true)).toBe(false)
    expect(mustSignIn({ kind: 'signedOut' }, false, false)).toBe(false)
  })

  it('remembers the setting, so an offline start without an account is gated too', async () => {
    const a = makeApp()
    a.server.requireLogin = true
    await a.account.startUp()
    expect(a.account.requireLogin).toBe(true)
    expect(a.account.hasAccount).toBe(false)

    const again = createAccount({ db: a.db, sync: a.sync, api: createAccountApi(a.server.fetch), confirm: a.confirm, reload: a.reload, seed: a.seed })
    a.server.offline = true
    await again.startUp()
    expect(again.state).toEqual({ kind: 'noServer' })
    expect(again.requireLogin).toBe(true)
  })

  it('takes a changed setting from the server, also with a stored account', async () => {
    const a = makeApp()
    await a.db.syncMeta.put({ key: 'accountId', value: 'u1' })
    a.server.me = anna
    a.server.requireLogin = true
    await a.account.startUp()
    expect([a.account.requireLogin, a.account.hasAccount]).toEqual([true, true])
    a.server.requireLogin = false
    await a.account.startUp()
    expect(a.account.requireLogin).toBe(false)
  })
})

describe('members of a shared list', () => {
  it('come from the server and stay readable offline', async () => {
    const a = makeApp()
    a.server.me = anna
    expect(await a.account.members('L1')).toEqual([{ userId: 'u1', handle: 'anna', displayName: 'Anna', role: 'owner' }])
    a.server.offline = true
    expect(await a.account.members('L1')).toEqual([{ userId: 'u1', handle: 'anna', displayName: 'Anna', role: 'owner' }])
    expect(await a.account.members('L2')).toBeNull() // never loaded
  })
})

describe('signing in through a provider', () => {
  it('keeps the secret here, sends only its hash, and returns to where it began', async () => {
    const a = makeApp()
    expect(await a.account.oidcSignIn('#/join/abc')).toBeNull()
    a.server.me = anna
    expect(await a.account.oidcFinish('code1')).toEqual({ back: '#/join/abc' })
    expect(a.account.state).toEqual({ kind: 'signedIn', me: anna })
    const [{ challenge }, { code, verifier }] = a.server.oidc
    expect(code).toBe('code1')
    expect(Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))).toString('hex')).toBe(challenge)
    expect(challenge).not.toBe(verifier)
  })

  it('takes no code that this device did not ask for, and none twice', async () => {
    const a = makeApp()
    a.server.me = anna
    expect(await a.account.oidcFinish('from-someone-else')).toEqual({ error: 'oidcFailed' })
    expect(a.server.oidc).toEqual([])
    a.server.me = null
    await a.account.oidcSignIn('')
    expect(await a.account.oidcFinish('code1')).toEqual({ error: 'notLinked' })
    expect(await a.account.oidcFinish('code1')).toEqual({ error: 'oidcFailed' })
  })
})
