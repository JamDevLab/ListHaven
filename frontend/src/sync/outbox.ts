// Records every local write as field changes in the `outbox` table, using a Dexie DBCore middleware.
// Why a middleware and not hooks: a hook can only write to tables that are in the transaction, and
// `db.tasks.update()` opens a transaction on `tasks` only. The middleware adds `outbox` and `syncMeta`
// to every read-write transaction, and sees every write (`update`/`modify`/`bulkUpdate` arrive as `put`).
import Dexie, { type DBCore, type DBCoreMutateRequest, type DBCoreTransaction } from 'dexie'
import { ENTITIES, diffRow, isEntity, serverId, type Entity, type Row } from './fields'
import { tick } from './hlc'
import type { FieldChange } from './merge'

/** A recorded change; `seq` is the local order. Ids are server-side ids. */
export type OutboxEntry = FieldChange & { seq?: number }
export interface MetaRow {
  key: string
  value: unknown
}

/** Transactions that record: read-write and started while recording was on. */
const recording = new WeakSet<object>()
/** Transactions that apply pulled changes; their writes are not recorded. */
const remote = new WeakSet<object>()
/** Per transaction: recording steps run one after another, so parallel writes never hand out the same HLC. */
const queues = new WeakMap<object, Promise<unknown>>()

/**
 * Call inside a Dexie transaction: its writes are not recorded.
 * Tagging works on the transaction object that Dexie passes to our `transaction()` and later to `mutate()`.
 */
export function markTransactionRemote(): void {
  remote.add(Dexie.currentTransaction.idbtrans)
}

export interface Outbox {
  /** Starts recording for this account (creates the device origin and clock on first use). */
  enable(accountId: string): Promise<void>
  disable(): void
  /** Turns every local row into field changes (first login). */
  enqueueAll(): Promise<void>
  /** Called after a local write was recorded; returns the unsubscribe function. */
  onWrite(listener: () => void): () => void
}

export function installOutbox(db: Dexie, now: () => number): Outbox {
  let on = false
  let core: DBCore
  const listeners = new Set<() => void>()
  const syncTables = ['outbox', 'syncMeta']

  /** Writes the field changes for `rows` (old rows are `undefined` for new ones) in `trans`, if an account is set. */
  async function record(trans: DBCoreTransaction, entity: Entity, rows: Row[], olds: (Row | undefined)[]): Promise<void> {
    const [clock, account] = await core.table('syncMeta').getMany({ trans, keys: ['hlc', 'accountId'] })
    if (!clock || !account) return
    let hlc = clock.value as string
    const entries: OutboxEntry[] = rows.flatMap((row, i) =>
      diffRow(entity, olds[i], row, account.value).map(({ field, value }) => ({
        entity,
        id: serverId(entity, row, account.value),
        field,
        value,
        hlc: (hlc = tick(hlc, now())),
      })),
    )
    if (!entries.length) return
    await core.table('outbox').mutate({ trans, type: 'add', values: entries })
    await core.table('syncMeta').mutate({ trans, type: 'put', values: [{ key: 'hlc', value: hlc }] })
    listeners.forEach((l) => l())
  }

  const enqueue = <T>(trans: object, step: () => Promise<T>): Promise<T> => {
    const result = (queues.get(trans) ?? Promise.resolve()).then(step)
    queues.set(trans, result.catch(() => {}))
    return result
  }

  db.use({
    stack: 'dbcore',
    name: 'listhaven-outbox',
    create(down) {
      core = down
      return {
        ...down,
        transaction(stores, mode, options) {
          const records = on && mode === 'readwrite' && stores.some(isEntity)
          const trans = down.transaction(records ? [...new Set([...stores, ...syncTables])] : stores, mode, options)
          if (records) recording.add(trans)
          return trans
        },
        table(name) {
          const table = down.table(name)
          if (!isEntity(name)) return table
          return {
            ...table,
            async mutate(req: DBCoreMutateRequest) {
              if ((req.type !== 'add' && req.type !== 'put') || !recording.has(req.trans) || remote.has(req.trans)) return table.mutate(req)
              // shortcut: hard deletes are not recorded; the stores delete by flag (`deleted`). Record them if a store starts deleting rows.
              const keys = req.keys ?? req.values.map((v) => table.schema.primaryKey.extractKey!(v))
              return enqueue(req.trans, async () => {
                const olds = req.type === 'put' ? await table.getMany({ trans: req.trans, keys }) : []
                const res = await table.mutate(req)
                const written = req.values.map((_, i) => i).filter((i) => !res.failures[i])
                await record(req.trans, name as Entity, written.map((i) => req.values[i]), written.map((i) => olds[i]))
                return res
              })
            },
          }
        },
      }
    },
  })

  return {
    async enable(accountId) {
      await db.transaction('rw', db.table('syncMeta'), async () => {
        const meta = db.table<MetaRow, string>('syncMeta')
        const origin = ((await meta.get('origin'))?.value as string | undefined) ?? crypto.randomUUID()
        await meta.put({ key: 'origin', value: origin })
        if (!(await meta.get('hlc'))) await meta.put({ key: 'hlc', value: tick(`${'0'.repeat(15)}:00000:${origin}`, now()) })
        await meta.put({ key: 'accountId', value: accountId })
      })
      on = true
    },
    disable() {
      on = false
    },
    async enqueueAll() {
      const entityTables = Object.keys(ENTITIES).map((name) => db.table<Row>(name))
      await db.transaction('rw', [...entityTables, db.table('outbox'), db.table('syncMeta')], async () => {
        const trans = Dexie.currentTransaction.idbtrans
        for (const table of entityTables) {
          const rows = await table.toArray()
          await enqueue(trans, () => record(trans, table.name as Entity, rows, []))
        }
      })
    },
    onWrite(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
  }
}
