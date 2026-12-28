// The sync round: push the outbox, pull what is new, and decide when to do that.
import type { ListHavenDB } from '../db/db'
import type { Task } from '../tasks/task'
import { applyPage, type Pulled } from './apply'
import { fetchEventSource } from './eventStream'
import { tick, tooFarAhead } from './hlc'
import { fieldKey, type FieldChange } from './merge'

/** `null` while the engine is not running. */
export type SyncStatus = 'synced' | 'pending' | 'offline' | 'error' | 'signedOut'

export interface EngineOptions {
  fetch?: typeof fetch
  now?: () => number
  /** Prefix of the API paths; the web app uses its own origin. */
  baseUrl?: string
  /** Opens the server's event stream; default: read with this engine's fetch (sends the app's token). */
  events?: (url: string) => EventSourceLike
  /** After every pull, with the tasks that got another date or assignee as they were before. */
  onPulled?: (pulled: Pulled, known: Set<string>) => Promise<void>
  /** After the tasks are in step: sends the photos the server does not have yet. */
  upload?: () => Promise<void>
}

/** The part of EventSource the engine uses. */
export interface EventSourceLike extends EventTarget {
  readonly readyState: number
  close(): void
}
const CLOSED = 2

const BATCH = 1000
/** The server refuses bodies over 2 MB as a whole; stay well below (a single value is at most 100 KB). */
const BATCH_BYTES = 1024 * 1024
const PULL_LIMIT = 500
const DELAY_AFTER_WRITE_MS = 1000
/** While the event stream is open the other devices hear of a push at once, so push sooner: the ~1 s target. */
const DELAY_WHILE_LIVE_MS = 300
const INTERVAL_MS = 30_000

class SignedOut extends Error {}
class HttpError extends Error {
  constructor(readonly status: number, path: string) {
    super(`${path}: HTTP ${status}`)
  }
}
/** Push results that mean "this device's view of the list is wrong": load the list again. */
const REPAIR_REASONS = ['forbidden', 'not-a-member']
const BACKFILL = 'backfill:'

export function createSyncEngine(db: ListHavenDB, { fetch: send = (...a) => fetch(...a), now = Date.now, baseUrl = '', events = (url: string) => fetchEventSource(url, send), onPulled, upload }: EngineOptions = {}) {
  let running = false
  let signedOut = false
  /** Why the last round failed: no answer, or an answer that is an error. */
  let failed: 'offline' | 'error' | null = null
  let hasPending = false
  let roundActive = false
  let status: SyncStatus | null = null
  /** Time (ms) the last round finished without error; in memory only, so `null` until the first round after a start. */
  let lastSync: number | null = null
  let published: number | null = null
  const subscribers = new Set<(s: SyncStatus | null, lastSync: number | null) => void>()
  let current: Promise<void> | null = null
  let again = false
  let cleanup: (() => void) | null = null

  function publish() {
    const next: SyncStatus | null = !running
      ? null
      : signedOut
        ? 'signedOut'
        : failed
          ? failed
          : roundActive || hasPending
            ? 'pending'
            : 'synced'
    if (next === status && lastSync === published) return
    status = next
    published = lastSync
    subscribers.forEach((s) => s(status, lastSync))
  }

  async function call<T>(path: string, init?: RequestInit): Promise<T> {
    const res = await send(baseUrl + path, init)
    if (res.status === 401) throw new SignedOut()
    if (!res.ok) throw new HttpError(res.status, path)
    return res.json()
  }

  async function push(restamped = false): Promise<void> {
    // Entries written while the round runs have a higher seq and stay for the next round.
    const last = await db.outbox.orderBy('seq').last()
    if (!last) return
    const entries = await db.outbox.where('seq').belowOrEqual(last.seq!).toArray()
    // Only the newest change per field is sent; the older ones are superseded.
    const newest = new Map<string, FieldChange>()
    for (const { entity, id, field, value, hlc } of entries) newest.set(fieldKey({ entity, id, field }), { entity, id, field, value, hlc })
    const ahead = new Set<string>()
    let serverNow: number | undefined
    for (const batch of batches([...newest.values()])) {
      const { results, now: at } = await call<{ results: { status: string; reason?: string }[]; now?: number }>('/api/v1/sync/push', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ changes: batch }),
      })
      for (const [j, r] of results.entries()) {
        if (r.status !== 'rejected') continue
        if (r.reason === 'hlc-too-far-ahead') {
          ahead.add(fieldKey(batch[j]))
          serverNow = at
          continue
        }
        console.warn('sync: change rejected', batch[j], r.reason)
        if (REPAIR_REASONS.includes(r.reason ?? '')) await queueBackfill(await listOf(batch[j]))
      }
    }
    // Only now, after every batch got its results: a network error above keeps everything for a retry (idempotent).
    await db.outbox.where('seq').belowOrEqual(last.seq!).filter((e) => !ahead.has(fieldKey(e))).delete()
    if (!ahead.size) return
    if (restamped || serverNow === undefined) throw new HttpError(200, 'push: device clock ahead')
    await restamp(ahead, serverNow)
    await push(true)
  }

  /**
   * This device's clock runs more than an hour ahead, so the server refused these fields. They are stamped anew with
   * the server's time, in the order they were made, and so is the device's own clock: else it would stay ahead
   * even after the user set the time right.
   */
  async function restamp(fields: Set<string>, serverNow: number): Promise<void> {
    await db.transaction('rw', db.outbox, db.syncMeta, async () => {
      const origin = (await db.syncMeta.get('origin'))!.value as string
      let hlc = `${'0'.repeat(15)}:00000:${origin}`
      for (const e of await db.outbox.orderBy('seq').toArray()) {
        if (!fields.has(fieldKey(e)) && !tooFarAhead(e.hlc, serverNow)) continue
        hlc = tick(hlc, serverNow)
        await db.outbox.update(e.seq!, { hlc })
      }
      await db.syncMeta.put({ key: 'hlc', value: hlc })
    })
  }

  /** The list a change belongs to, as far as this device knows. */
  async function listOf({ entity, id, field, value }: FieldChange): Promise<string | undefined> {
    if (entity === 'lists') return id
    if (entity === 'listMembers' || entity === 'suggestions') return id.split(':')[0]
    if (entity === 'tasks' && field === 'listId' && typeof value === 'string') return value
    const taskId = entity === 'taskStars' || entity === 'reminders' ? id.split(':')[0] : id
    return (await db.tasks.get(taskId))?.listId
  }

  /** Loads a list again from the start of its history (after joining it, or to undo a rejected change). */
  async function queueBackfill(listId: string | undefined): Promise<void> {
    if (listId && !(await db.syncMeta.get(BACKFILL + listId))) await db.syncMeta.put({ key: BACKFILL + listId, value: 0 })
  }

  async function backfill(): Promise<void> {
    for (const key of await db.syncMeta.where('key').startsWith(BACKFILL).primaryKeys()) {
      const listId = key.slice(BACKFILL.length)
      let more = true
      while (more) {
        const since = (await db.syncMeta.get(key))!.value as number
        let page: { changes: FieldChange[]; cursor: number; more: boolean }
        try {
          page = await call(`/api/v1/sync/pull?list=${encodeURIComponent(listId)}&since=${since}&limit=${PULL_LIMIT}`)
        } catch (e) {
          if (!(e instanceof HttpError && e.status === 403)) throw e
          break // not a member (any more): its role row removes the list
        }
        await applyPage(db, page, now, key)
        more = page.more
      }
      await db.syncMeta.delete(key)
    }
  }

  /** Splits changes into requests of at most BATCH changes and about BATCH_BYTES of JSON. */
  function batches(changes: FieldChange[]): FieldChange[][] {
    const out: FieldChange[][] = [[]]
    let bytes = 0
    for (const c of changes) {
      const size = JSON.stringify(c).length
      if (out.at(-1)!.length && (out.at(-1)!.length >= BATCH || bytes + size > BATCH_BYTES)) {
        out.push([])
        bytes = 0
      }
      out.at(-1)!.push(c)
      bytes += size
    }
    return out
  }

  async function pull(): Promise<void> {
    const pulled: Pulled = { before: new Map(), added: new Set(), shopping: new Set() }
    const known = new Set(await db.lists.toCollection().primaryKeys())
    let more = true
    while (more) {
      const since = ((await db.syncMeta.get('cursor'))?.value as number | undefined) ?? 0
      const page = await call<{ changes: FieldChange[]; cursor: number; more: boolean }>(`/api/v1/sync/pull?since=${since}&limit=${PULL_LIMIT}`)
      for (const listId of await applyPage(db, page, now, 'cursor', pulled)) await queueBackfill(listId)
      more = page.more
    }
    await backfill()
    await onPulled?.(pulled, known)
  }

  async function round(): Promise<void> {
    roundActive = true
    publish()
    try {
      await push()
      await pull()
      await upload?.()
      failed = null
      lastSync = now()
    } catch (e) {
      if (e instanceof SignedOut) signedOut = true
      else failed = e instanceof HttpError ? 'error' : 'offline' // try again on the next trigger
    } finally {
      roundActive = false
      hasPending = (await db.outbox.count()) > 0
      publish()
    }
  }

  // Rounds never overlap: not in this tab (coalesced) and not across tabs (Web Lock; absent in some test environments).
  const locked = (fn: () => Promise<void>) => (globalThis.navigator?.locks ? navigator.locks.request('listhaven-sync', fn) : fn())

  function syncNow(): Promise<void> {
    if (!running || signedOut) return Promise.resolve()
    if (current) {
      again = true
      return current
    }
    current = (async () => {
      do {
        again = false
        await locked(round)
      } while (again && !signedOut)
    })().finally(() => (current = null))
    return current
  }

  return {
    get status() {
      return status
    },
    get lastSync() {
      return lastSync
    },
    subscribe(fn: (s: SyncStatus | null, lastSync: number | null) => void): () => void {
      subscribers.add(fn)
      return () => subscribers.delete(fn)
    },
    syncNow,
    /** Starts recording and syncing for this account. */
    async start(accountId: string): Promise<void> {
      cleanup?.()
      await db.recorder.enable(accountId)
      running = true
      lastSync = null
      signedOut = false
      failed = null
      hasPending = (await db.outbox.count()) > 0
      let timer: ReturnType<typeof setTimeout> | undefined
      // Live sync: the server says "changed" after commits this account can see. The browser reconnects by itself
      // after a network drop; a stream it gave up on (e.g. an HTTP error) is opened again with the next interval tick.
      let source: EventSourceLike | undefined
      let live = false
      const openEvents = () => {
        if (!events || signedOut || (source && source.readyState !== CLOSED)) return
        source = events(`${baseUrl}/api/v1/sync/events`)
        source.addEventListener('open', () => {
          live = true
          void syncNow() // catch up on what happened while the stream was closed
        })
        source.addEventListener('error', () => (live = false))
        source.addEventListener('changed', () => void syncNow())
      }
      openEvents()
      const offWrite = db.recorder.onWrite(() => {
        hasPending = true
        publish()
        clearTimeout(timer)
        timer = setTimeout(() => void syncNow(), live ? DELAY_WHILE_LIVE_MS : DELAY_AFTER_WRITE_MS)
      })
      const interval = setInterval(() => {
        openEvents()
        void syncNow()
      }, INTERVAL_MS)
      const onVisible = () => globalThis.document.visibilityState === 'visible' && (openEvents(), void syncNow())
      const onOnline = () => (openEvents(), void syncNow())
      globalThis.document?.addEventListener('visibilitychange', onVisible)
      globalThis.window?.addEventListener('online', onOnline)
      cleanup = () => {
        source?.close()
        offWrite()
        clearTimeout(timer)
        clearInterval(interval)
        globalThis.document?.removeEventListener('visibilitychange', onVisible)
        globalThis.window?.removeEventListener('online', onOnline)
      }
      publish()
      void syncNow()
    },
    /** One round without timers or the event stream, for Android's background sync. Writes are only recorded when the caller enabled the recorder. */
    async once(): Promise<'synced' | 'offline' | 'error' | 'signedOut'> {
      running = true
      await syncNow()
      running = false
      return signedOut ? 'signedOut' : (failed ?? 'synced')
    },
    stop(): void {
      cleanup?.()
      cleanup = null
      db.recorder.disable()
      running = false
      publish()
    },
  }
}

export type SyncEngine = ReturnType<typeof createSyncEngine>
