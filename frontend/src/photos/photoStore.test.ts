import 'fake-indexeddb/auto'
import { describe, expect, it, vi } from 'vitest'
import { createBackup, importBackup, parseBackup } from '../backup/backup'
import { ListHavenDB, LOCAL_USER } from '../db/db'
import { createListStore } from '../lists/listStore'
import { createTaskStore } from '../tasks/taskStore'
import { isPhoto, photoOf } from './photo'
import { createPhotoStore } from './photoStore'

const THUMB = 'data:image/jpeg;base64,/9j/4AAQ'
const JPEG = [0xff, 0xd8, 0xff, 0xe0]
const large = (bytes = 100) => new Blob([new Uint8Array([...JPEG, ...new Array(bytes - 4).fill(7)])], { type: 'image/jpeg' })
const DAY = 24 * 3600 * 1000

let n = 0
async function device() {
  const db = new ListHavenDB(`photos-${++n}`)
  const tasks = createTaskStore(db, { userId: LOCAL_USER })
  const list = await createListStore(db, { userId: LOCAL_USER }).create({ name: 'Home', listType: 'todo' })
  const clock = { now: 1_800_000_000_000, limit: Infinity }
  const server = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) =>
    init?.method === 'POST' ? new Response(null, { status: 204 }) : new Response(large(100), { headers: { 'content-type': 'image/jpeg' } }),
  )
  const photos = createPhotoStore(db, { fetch: server as typeof fetch, limit: () => clock.limit, now: () => ++clock.now })
  const withPhoto = async () => {
    const photo = await photos.add({ large: large(), thumb: THUMB })
    return { photo, task: await tasks.add(list.id, { title: 'x', attrs: { photo } }) }
  }
  return { db, tasks, list, clock, server, photos, withPhoto, ids: async () => (await db.photos.toArray()).map((p) => p.id).sort() }
}

describe('photos on the device', () => {
  it('sends a waiting photo to the list of its task and keeps it in the cache', async () => {
    const { db, list, server, photos, withPhoto } = await device()
    const { photo } = await withPhoto()
    await photos.upload()
    expect(server.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([[`/api/v1/lists/${list.id}/photos/${photo.id}`, 'POST']])
    expect((await db.photos.get(photo.id))?.state).toBe('stored')
    await photos.upload()
    expect(server).toHaveBeenCalledTimes(1)
  })

  it('evicts what was looked at longest ago, but never a photo the server does not have', async () => {
    const { clock, photos, server, withPhoto, ids } = await device()
    const { photo: own } = await withPhoto()
    clock.limit = 250
    await photos.load('l', 'a')
    await photos.load('l', 'b')
    await photos.load('l', 'a') // from the cache
    expect(server).toHaveBeenCalledTimes(2)
    await photos.load('l', 'c')
    expect(await ids()).toEqual([own.id, 'a', 'c'].sort())
    clock.limit = 0
    await photos.evict()
    expect(await ids()).toEqual([own.id])
  })

  it('keeps nothing from the server when the cache is off', async () => {
    const { clock, photos, withPhoto, ids } = await device()
    clock.limit = 0
    expect((await photos.load('l', 'a'))?.size).toBe(100)
    await withPhoto()
    await photos.upload()
    expect(await ids()).toEqual([])
  })

  it('has no picture when the server is away, has none or answers with something else', async () => {
    const { photos, server, ids } = await device()
    server.mockRejectedValueOnce(new TypeError('offline'))
    expect(await photos.load('l', 'a')).toBeNull()
    server.mockResolvedValueOnce(new Response(null, { status: 404 }))
    expect(await photos.load('l', 'a')).toBeNull()
    server.mockResolvedValueOnce(new Response('<html>', { headers: { 'content-type': 'text/html' } }))
    expect(await photos.load('l', 'a')).toBeNull()
    expect(await ids()).toEqual([])
  })

  it('stops asking a full server until the next start, and tries again when the task is not there yet', async () => {
    const { db, photos, server, withPhoto } = await device()
    const { photo } = await withPhoto()
    server.mockResolvedValueOnce(new Response(null, { status: 409 }))
    await photos.upload()
    server.mockResolvedValueOnce(new Response(null, { status: 507 }))
    await photos.upload()
    await photos.upload()
    expect(server).toHaveBeenCalledTimes(2)
    expect((await db.photos.get(photo.id))?.state).toBe('full')
  })

  it('drops a photo no task has after a day', async () => {
    const { clock, photos, withPhoto, ids } = await device()
    const { photo } = await withPhoto()
    await photos.add({ large: large(), thumb: THUMB })
    await photos.tidy()
    expect((await ids()).length).toBe(2)
    clock.now += DAY + 10
    await photos.tidy()
    expect(await ids()).toEqual([photo.id])
  })

  it('puts photos only this device has into the backup and restores them under a new id', async () => {
    const from = await device()
    const { photo } = await from.withPhoto()
    const sent = await from.withPhoto()
    await from.db.photos.update(sent.photo.id, { state: 'stored' })
    const backup = parseBackup(JSON.stringify(await createBackup(from.db)))
    expect(Object.keys(backup.photos!)).toEqual([photo.id])

    const to = await device()
    const [listId] = await importBackup(to.db, backup)
    const restored = (await to.tasks.tasksOf(listId)).map((t) => photoOf(t)!)
    expect(restored.map((p) => p.thumb)).toEqual([THUMB, THUMB])
    expect(restored.some((p) => p.id === photo.id)).toBe(false)
    const [here] = await to.db.photos.toArray()
    expect(restored.map((p) => p.id)).toContain(here.id)
    expect(new Uint8Array(await here.blob.arrayBuffer())).toEqual(new Uint8Array(await large().arrayBuffer()))
  })

  it('shows only a real preview', () => {
    expect(isPhoto({ id: 'a-1', thumb: THUMB })).toBe(true)
    for (const bad of [undefined, null, 'x', { id: 'a' }, { id: '../a', thumb: THUMB }, { id: 'a', thumb: 'https://example.org/a.jpg' }, { id: 'a', thumb: 'data:image/svg+xml;base64,AAAA' }]) expect(isPhoto(bad)).toBe(false)
  })
})
