import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { ListHavenDB, LOCAL_USER } from '../db/db'
import { t } from '../i18n/i18n'
import { createListStore, listName } from '../lists/listStore'
import { setNtfyUrl, setQuantityFromTitle } from '../settings/userSettings'
import { createTaskStore } from '../tasks/taskStore'
import { createBackup, importBackup, NewerBackup, NotABackup, parseBackup, type Backup } from './backup'

let n = 0
function device() {
  const db = new ListHavenDB(`backup-${++n}`)
  return { db, lists: createListStore(db, { userId: LOCAL_USER }), tasks: createTaskStore(db, { userId: LOCAL_USER }) }
}
type Device = ReturnType<typeof device>

/** What the user sees, without ids. */
async function content({ db, lists }: Device) {
  const groups = new Map((await lists.groups()).map((g) => [g.id, g.name]))
  const all = []
  for (const entry of await lists.all()) {
    const tasks = (await db.tasks.where('listId').equals(entry.list.id).toArray()).filter((x) => !x.deleted)
    tasks.sort((a, b) => (a.position < b.position ? -1 : 1))
    const show = async (parent: string | null): Promise<unknown[]> =>
      Promise.all(
        tasks.filter((x) => x.parentId === parent).map(async (x) => ({
          title: x.title, done: x.done, note: x.note, due: x.dueDate, time: x.dueTime, rrule: x.rrule, attrs: x.attrs, doneBy: x.doneBy,
          star: !!(await db.taskStars.get([x.id, LOCAL_USER])), remindAt: (await db.reminders.get([x.id, LOCAL_USER]))?.remindAt, subs: await show(x.id),
        })),
      )
    all.push({ name: listName(entry), type: entry.list.listType, role: entry.member.role, pinned: entry.member.pinned, group: groups.get(entry.member.groupId ?? ''), tasks: await show(null) })
  }
  return all
}

async function filled(): Promise<Device> {
  const d = device()
  const home = await d.lists.create({ name: 'Home', listType: 'todo' })
  const shop = await d.lists.create({ name: 'Shop', listType: 'shopping' })
  const gone = await d.lists.create({ name: 'Gone', listType: 'todo' })
  await d.lists.remove(gone.id)
  await d.lists.setGroup(shop.id, (await d.lists.createGroup('Family')).id)
  await d.lists.setPinned(shop.id, true)
  await d.lists.move(shop.id, 'up')
  const bins = await d.tasks.add(home.id, { title: 'Bins' })
  await d.tasks.add(home.id, { title: 'Paper', parentId: bins.id })
  await d.tasks.update(bins.id, { note: 'blue', dueDate: '2027-01-04', dueTime: '18:00', rrule: 'FREQ=WEEKLY' })
  await d.tasks.setReminder(bins.id, 1_800_000_000_000)
  const windows = await d.tasks.add(home.id, { title: 'Windows' })
  await d.tasks.setDone(windows.id, true)
  await d.tasks.setStar(windows.id, true)
  await d.tasks.add(shop.id, { title: 'Milk', attrs: { quantity: 2, unit: 'l' } })
  await d.tasks.remove((await d.tasks.add(shop.id, { title: 'Removed' })).id)
  return d
}

const viaFile = (b: Backup) => parseBackup(JSON.stringify(b))

describe('backup', () => {
  it('restores everything on an empty device and replaces its empty start list', async () => {
    const a = await filled()
    await setQuantityFromTitle(a.db, false)
    await setNtfyUrl(a.db, 'https://ntfy.sh/secret-topic')
    const file = await createBackup(a.db)
    expect(JSON.stringify(file)).not.toContain('secret-topic')
    expect(file.tasks.map((x) => x.title)).not.toContain('Removed')

    const b = device()
    await b.lists.create({ name: t('seed.todo'), listType: 'todo' })
    expect(await importBackup(b.db, viaFile(file))).toHaveLength(2)
    expect(await content(b)).toEqual(await content(a))
    expect((await content(b)).map((l) => l.name)).toEqual(['Shop', 'Home'])
    expect((await b.db.userSettings.get(LOCAL_USER))?.quantityFromTitle).toBe(false)
  })

  it('adds nothing twice, also after signing in, and leaves existing lists alone', async () => {
    const a = await filled()
    const file = viaFile(await createBackup(a.db))
    const home = (await a.lists.all()).find((e) => e.list.name === 'Home')!.list
    await a.tasks.add(home.id, { title: 'Later' })
    const before = await content(a)
    expect(await importBackup(a.db, file)).toEqual([])
    expect(await content(a)).toEqual(before)

    const b = device()
    await importBackup(b.db, file)
    expect(await importBackup(b.db, file)).toEqual([])
    await b.db.syncMeta.put({ key: 'accountId', value: 'acct-1' })
    expect(await importBackup(b.db, file)).toEqual([])
    expect(await b.lists.all()).toHaveLength(2)
  })

  it('brings back a deleted list, again and again, without its later tasks', async () => {
    const a = await filled()
    const file = viaFile(await createBackup(a.db))
    const wanted = (await content(a)).find((l) => l.name === 'Home')
    for (let i = 0; i < 2; i++) {
      const home = (await a.lists.all()).find((e) => e.list.name === 'Home')!.list
      await a.tasks.add(home.id, { title: 'Later' })
      await a.lists.remove(home.id)
      expect(await importBackup(a.db, file)).toHaveLength(1)
      expect((await content(a)).find((l) => l.name === 'Home')).toEqual(wanted)
    }
  })

  it('a list shared by someone else comes back as an own, editable list; other accounts are left out', async () => {
    const a = await filled()
    const file = await createBackup(a.db)
    file.listMembers.forEach((m) => (m.role = 'viewer'))
    file.tasks.forEach((x) => (x.doneBy = 'someone-else'))
    const b = device()
    await importBackup(b.db, viaFile(file))
    const lists = await content(b)
    expect(lists.map((l) => l.role)).toEqual(['owner', 'owner'])
    expect(await b.db.tasks.filter((x) => x.doneBy !== undefined).count()).toBe(0)
  })

  it('restores next to a list that was joined by an invite and has no sort key', async () => {
    const b = device()
    await b.db.lists.add({ id: 's1', name: 'Shared', listType: 'todo', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null })
    await b.db.listMembers.add({ listId: 's1', userId: LOCAL_USER, role: 'editor', sortKey: '', groupId: null, pinned: false, archived: false, viewSort: 'own' })
    await importBackup(b.db, viaFile(await createBackup((await filled()).db)))
    expect((await content(b)).map((l) => l.name)).toEqual(['Shared', 'Shop', 'Home'])
  })

  it('leaves out broken values and keeps the rest', async () => {
    const file = {
      format: 'listhaven-backup', version: 1,
      lists: [{ id: 'l', name: 'L', listType: 'todo', categoryOrder: [1], resetEvery: 'hourly' }, { id: 'x' }, null],
      tasks: [
        { id: 'a', listId: 'l', title: 'A', position: '!!', dueDate: '2026-99-99', rrule: 'nope', attrs: 'x', parentId: 'a' },
        { id: 'b', listId: 'l', title: 'B', position: '!!', parentId: 'missing' },
        { id: 'c', listId: 'l' },
        { id: 'd', listId: 'other', title: 'D' },
      ],
      suggestions: 'none',
    }
    const b = device()
    await importBackup(b.db, parseBackup(JSON.stringify(file)))
    const rows = await b.db.tasks.toArray()
    expect(rows.map((x) => [x.title, x.parentId, x.dueDate, x.rrule, x.attrs]).sort()).toEqual([['A', null, undefined, undefined, {}], ['B', null, undefined, undefined, {}]])
    await b.tasks.add(rows[0].listId, { title: 'New' }) // positions are usable
  })

  it('refuses other files and files of a newer version', () => {
    expect(() => parseBackup('no json')).toThrow(NotABackup)
    expect(() => parseBackup('{"kind":"tasks#taskLists","items":[]}')).toThrow(NotABackup)
    expect(() => parseBackup('{"format":"listhaven-backup","version":2}')).toThrow(NewerBackup)
  })
})
