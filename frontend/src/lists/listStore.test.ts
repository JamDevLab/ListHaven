import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { createTaskStore } from '../tasks/taskStore'
import { groupOf } from '../listtypes/arrange'
import { board } from '../listtypes/builtin'
import { withColumns } from '../listtypes/columns'
import { addTag } from './tags'
import { createListStore, listName, type ListStore } from './listStore'

let db: ListHavenDB
let lists: ListStore
let dbCount = 0

beforeEach(() => {
  db = new ListHavenDB(`lists-${++dbCount}`)
  lists = createListStore(db, { userId: 'me' })
})

const names = async (store = lists) => (await store.all()).map((e) => e.list.name)

describe('list store', () => {
  it('creates lists in order with sensible defaults', async () => {
    await lists.create({ name: 'Meine Aufgaben', listType: 'todo' })
    await lists.create({ name: 'Wocheneinkauf', listType: 'shopping' })
    expect(await names()).toEqual(['Meine Aufgaben', 'Wocheneinkauf'])
    expect((await lists.all())[1]).toMatchObject({
      list: { listType: 'shopping', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null },
      member: { role: 'owner', groupId: null, pinned: false, archived: false, viewSort: 'own' },
    })
  })

  it('creates a list with its settings', async () => {
    const group = await lists.createGroup('Home')
    const { id } = await lists.create({ name: 'Gym', listType: 'routine', icon: 'barbell', addToTop: false, resetEvery: 'weekly' }, { groupId: group.id, pinned: true })
    expect((await lists.all()).find((e) => e.list.id === id)).toMatchObject({ list: { icon: 'barbell', addToTop: false, resetEvery: 'weekly', deleteDoneAfterWeeks: null }, member: { groupId: group.id, pinned: true, role: 'owner' } })
  })

  describe('with lists joined by an invite, which have no place yet', () => {
    beforeEach(async () => {
      for (const id of ['s1', 's2']) {
        await db.lists.add({ id, name: id, listType: 'todo', extraFields: [], addToTop: true, deleteDoneAfterWeeks: null })
        await db.listMembers.add({ listId: id, userId: 'me', role: 'editor', sortKey: '', groupId: null, pinned: false, archived: false, viewSort: 'own' })
      }
    })

    it('creates a list after them', async () => {
      await lists.create({ name: 'own', listType: 'todo' })
      expect(await names()).toEqual(['s1', 's2', 'own'])
    })

    it('moves lists around them', async () => {
      const own = await lists.create({ name: 'own', listType: 'todo' })
      await lists.move(own.id, 'up')
      expect(await names()).toEqual(['s1', 'own', 's2'])
      await lists.moveTo(own.id, 's1', 'before')
      expect(await names()).toEqual(['own', 's1', 's2'])
      await lists.move('s2', 'up')
      expect(await names()).toEqual(['own', 's2', 's1'])
    })
  })

  it('renames a list and changes its type without touching task values', async () => {
    const list = await lists.create({ name: 'Einkauf', listType: 'shopping' })
    const tasks = createTaskStore(db, { userId: 'me' })
    await tasks.add(list.id, { title: 'Milch', attrs: { quantity: 2, unit: 'l' } })
    await lists.rename(list.id, 'Sachen')
    await lists.setType(list.id, 'todo')
    expect((await lists.all())[0].list).toMatchObject({ name: 'Sachen', listType: 'todo' })
    expect((await tasks.tasksOf(list.id))[0].attrs).toEqual({ quantity: 2, unit: 'l' })
  })

  it('keeps both of two tags added at the same moment, but no name twice', async () => {
    const list = await lists.create({ name: 'Work', listType: 'todo' })
    await Promise.all(['Bug', 'Ready', 'bug'].map((name) => lists.changeTags(list.id, (now) => addTag(now, name))))
    expect((await db.lists.get(list.id))!.tags).toMatchObject([{ name: 'Bug', color: 'red' }, { name: 'Ready', color: 'orange' }])
  })

  it('keeps every task in its column when the columns of a board are sorted, and moves those of a deleted one to the first', async () => {
    const list = await lists.create({ name: 'Work', listType: 'board' })
    const tasks = createTaskStore(db, { userId: 'me' })
    const loose = await tasks.add(list.id, { title: 'Loose' })
    const doing = await tasks.add(list.id, { title: 'Doing', attrs: { stage: 'doing' } })
    const stored = async () => (await db.lists.get(list.id))!.columns
    const column = async (id: string) => groupOf((await db.tasks.get(id))!, withColumns(board, await stored()))
    await lists.changeColumns(list.id, ([a, b, done]) => [b, a, done])
    expect(await stored()).toEqual([{ id: 'doing' }, { id: 'open' }, { id: 'done' }])
    expect([await column(loose.id), await column(doing.id)]).toEqual(['open', 'doing'])
    expect((await lists.duplicate(list.id, 'Copy')).columns).toEqual(await stored())
    await lists.changeColumns(list.id, (now) => now.filter((c) => c.id !== 'open'))
    expect(await column(loose.id)).toBe('doing')
  })

  it('duplicates a list: subtasks under their copy, everything open, the original unchanged', async () => {
    const list = await lists.create({ name: 'Summer', listType: 'packing' })
    await lists.setChoices(list.id, { resetEvery: 'weekly', photos: false, grouped: false })
    await lists.setIcon(list.id, 'tent')
    await lists.changeCategories(list.id, () => [{ id: 'Baby', name: 'Baby' }])
    await lists.changeTags(list.id, () => [{ id: 't', name: 'Beach', color: 'blue' }])
    const tasks = createTaskStore(db, { userId: 'me' })
    const bag = await tasks.add(list.id, { title: 'Bag', attrs: { quantity: 2 } })
    await tasks.add(list.id, { title: 'Zip', parentId: bag.id })
    const gone = await tasks.add(list.id, { title: 'Gone' })
    await tasks.remove(gone.id)
    await tasks.setDone(bag.id, true)
    const copy = await lists.duplicate(list.id, 'Winter')
    expect(copy).toMatchObject({ name: 'Winter', listType: 'packing', resetEvery: 'weekly', photos: false, grouped: false, icon: 'tent', categories: [{ id: 'Baby', name: 'Baby' }], tags: [{ id: 't', name: 'Beach' }] })
    const copied = await tasks.tasksOf(copy.id)
    const newBag = copied.find((t) => t.title === 'Bag')!
    expect(copied.map((t) => t.title).sort()).toEqual(['Bag', 'Zip'])
    expect(newBag).toMatchObject({ done: false, attrs: { quantity: 2 } })
    expect(newBag.id).not.toBe(bag.id)
    expect('doneAt' in newBag).toBe(false)
    expect(copied.find((t) => t.title === 'Zip')!.parentId).toBe(newBag.id)
    expect((await tasks.tasksOf(list.id)).find((t) => t.id === bag.id)!.done).toBe(true)
  })

  it('keeps list groups, pinning, archive and view sort per user', async () => {
    const list = await lists.create({ name: 'Haushalt', listType: 'todo' })
    const anna = createListStore(db, { userId: 'anna' })
    await anna.join(list.id, 'editor')
    const group = await lists.createGroup('Zuhause')
    await lists.setGroup(list.id, group.id)
    await lists.setPinned(list.id, true)
    await lists.setViewSort(list.id, 'due')
    await lists.archive(list.id, true)
    expect((await lists.all())[0].member).toMatchObject({ groupId: group.id, pinned: true, viewSort: 'due', archived: true })
    expect((await anna.all())[0].member).toMatchObject({ role: 'editor', groupId: null, pinned: false, viewSort: 'own', archived: false })
    expect((await lists.groups()).map((g) => g.name)).toEqual(['Zuhause'])
    expect(await anna.groups()).toEqual([])
  })

  it('shows only lists the user is a member of', async () => {
    await lists.create({ name: 'Privat', listType: 'todo' })
    expect(await names(createListStore(db, { userId: 'anna' }))).toEqual([])
  })

  it('hides a deleted list and keeps a tombstone', async () => {
    const list = await lists.create({ name: 'Weg', listType: 'todo' })
    await lists.create({ name: 'Bleibt', listType: 'todo' })
    await lists.remove(list.id)
    expect(await names()).toEqual(['Bleibt'])
    expect(await db.lists.get(list.id)).toMatchObject({ deleted: true })
  })
})

describe('list settings and order', () => {
  it('changes per-list settings', async () => {
    const list = await lists.create({ name: 'A', listType: 'todo' })
    await lists.setChoices(list.id, { addToTop: false, deleteDoneAfterWeeks: 4 })
    expect((await lists.all())[0].list).toMatchObject({ addToTop: false, deleteDoneAfterWeeks: 4 })
  })

  it('brings a deleted list back', async () => {
    const list = await lists.create({ name: 'A', listType: 'todo' })
    await lists.remove(list.id)
    expect(await names()).toEqual([])
    await lists.restore(list.id)
    expect(await names()).toEqual(['A'])
  })

  it('moves a list up or down in this user\'s order', async () => {
    for (const name of ['A', 'B', 'C']) await lists.create({ name, listType: 'todo' })
    const c = (await lists.all())[2].list.id
    expect(await lists.move(c, 'up')).toBe(true)
    expect(await names()).toEqual(['A', 'C', 'B'])
    expect(await lists.move((await lists.all())[0].list.id, 'up')).toBe(false)
  })

  it('drops a list before or after another one and takes over its group', async () => {
    for (const name of ['A', 'B', 'C']) await lists.create({ name, listType: 'todo' })
    const id = async (name: string) => (await lists.all()).find((e) => e.list.name === name)!.list.id
    const g = await lists.createGroup('Home')
    await lists.setGroup(await id('B'), g.id)
    await lists.moveTo(await id('A'), await id('C'), 'after')
    expect(await names()).toEqual(['B', 'C', 'A'])
    await lists.moveTo(await id('A'), await id('B'), 'before')
    expect(await names()).toEqual(['A', 'B', 'C'])
    expect((await lists.all())[0].member.groupId).toBe(g.id)
  })
})

describe('list groups', () => {
  it('renames, collapses and deletes groups; lists of a deleted group become ungrouped', async () => {
    const list = await lists.create({ name: 'A', listType: 'todo' })
    const g = await lists.createGroup('Home')
    await lists.setGroup(list.id, g.id)
    await lists.renameGroup(g.id, 'House')
    await lists.setGroupCollapsed(g.id, true)
    expect(await lists.groups()).toMatchObject([{ name: 'House', collapsed: true }])
    await lists.removeGroup(g.id)
    expect(await lists.groups()).toEqual([])
    expect((await lists.all())[0].member.groupId).toBeNull()
  })
})

describe('own list name', () => {
  it('shows the own name instead of the list name; empty goes back', async () => {
    const list = await lists.create({ name: 'Family shopping', listType: 'shopping' })
    const entry = async () => (await lists.all()).find((e) => e.list.id === list.id)
    await lists.setOwnName(list.id, 'Groceries')
    expect(listName(await entry())).toBe('Groceries')
    expect((await entry())?.list.name).toBe('Family shopping') // the list itself keeps its name
    await lists.setOwnName(list.id, '')
    expect(listName(await entry())).toBe('Family shopping')
  })
})
