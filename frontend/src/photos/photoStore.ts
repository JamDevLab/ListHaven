// The large photos on this device: those the server does not have yet, and a cache of the others.
import type { ListHavenDB } from '../db/db'
import { photoOf, type Photo } from './photo'

export interface StoredPhoto {
  id: string
  blob: Blob
  /** `waiting`: only on this device, never evicted. `full`: the server has no room for it. */
  state: 'waiting' | 'full' | 'stored'
  /** When it was added or last looked at (ms). */
  usedAt: number
}

export interface PhotoStoreOptions {
  fetch: typeof fetch
  /** Most bytes the cache may take: 0 keeps nothing, Infinity everything. */
  limit: () => number
  now?: () => number
}

const DAY = 24 * 3600 * 1000

export function createPhotoStore(db: ListHavenDB, { fetch: send, limit, now = Date.now }: PhotoStoreOptions) {
  const path = (listId: string, id: string) => `/api/v1/lists/${encodeURIComponent(listId)}/photos/${id}`
  const cached = () => db.photos.filter((p) => p.state === 'stored').toArray()
  const sum = (all: StoredPhoto[]) => all.reduce((n, p) => n + p.blob.size, 0)
  const listsByPhoto = async () => new Map((await db.tasks.filter((t) => t.attrs.photo !== undefined).toArray()).map((t) => [photoOf(t)?.id, t.listId]))
  /** Refused in this session; asked again after the next start. */
  const refused = new Set<string>()

  /** Drops the photos looked at longest ago until the cache fits. */
  async function evict(): Promise<void> {
    const all = (await cached()).sort((a, b) => a.usedAt - b.usedAt)
    let over = sum(all) - limit()
    const gone: string[] = []
    for (const p of all) {
      if (over <= 0) break
      gone.push(p.id)
      over -= p.blob.size
    }
    await db.photos.bulkDelete(gone)
  }

  return {
    evict,
    /** Keeps a new large picture and returns the value for the task. */
    async add({ large, thumb }: { large: Blob; thumb: string }): Promise<Photo> {
      const id = crypto.randomUUID()
      await db.photos.add({ id, blob: large, state: 'waiting', usedAt: now() })
      return { id, thumb }
    },

    /** The large picture, from this device or the server; null when neither has it or the server cannot be reached. */
    async load(listId: string, id: string): Promise<Blob | null> {
      const here = await db.photos.get(id)
      if (here) {
        await db.photos.update(id, { usedAt: now() })
        return here.blob
      }
      const res = await send(path(listId, id)).catch(() => null)
      if (!res?.ok || !res.headers.get('content-type')?.startsWith('image/jpeg')) return null
      const blob = new Blob([await res.arrayBuffer()], { type: 'image/jpeg' })
      if (limit() > 0) {
        await db.photos.put({ id, blob, state: 'stored', usedAt: now() })
        await evict()
      }
      return blob
    },

    /** Part of the sync, after the tasks: the server only takes a photo that a task has. */
    async upload(): Promise<void> {
      const waiting = await db.photos.filter((p) => p.state !== 'stored' && !refused.has(p.id)).toArray()
      if (!waiting.length) return
      const lists = await listsByPhoto()
      for (const p of waiting) {
        const listId = lists.get(p.id)
        if (!listId) continue
        const res = await send(path(listId, p.id), { method: 'POST', headers: { 'content-type': 'image/jpeg' }, body: p.blob })
        if (res.ok) await db.photos.update(p.id, { state: 'stored' })
        else if (res.status === 507 || (res.status < 500 && ![401, 409, 429].includes(res.status))) {
          refused.add(p.id)
          if (res.status === 507) await db.photos.update(p.id, { state: 'full' })
        }
      }
      await evict()
    },

    /**
     * Drops photos no task has: replaced ones, and those of a dialog that was left. For a day they stay, for "Undo".
     * shortcut: without a server a deleted task keeps its photo, as the trash is never emptied there; empty both when space gets short.
     */
    async tidy(): Promise<void> {
      const old = await db.photos.filter((p) => p.state !== 'stored' && p.usedAt < now() - DAY).primaryKeys()
      if (!old.length) return
      const used = await listsByPhoto()
      await db.photos.bulkDelete(old.filter((id) => !used.has(id)))
    },

    cacheSize: async (): Promise<number> => sum(await cached()),
    async clearCache(): Promise<void> {
      await db.photos.bulkDelete((await cached()).map((p) => p.id))
    },
  }
}

export type PhotoStore = ReturnType<typeof createPhotoStore>
