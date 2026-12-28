import 'fake-indexeddb/auto'
import { beforeEach, describe, expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { suggestionId } from '../listtypes/suggestions'
import { createSuggestionStore, type SuggestionStore } from './suggestionStore'
import { createTaskStore, type TaskStore } from './taskStore'

let db: ListHavenDB
let store: TaskStore
let sugg: SuggestionStore
let clock: string
let n = 0

beforeEach(async () => {
  db = new ListHavenDB(`sugg-${++n}`)
  clock = '2026-11-24T12:00:00.000Z'
  store = createTaskStore(db, { userId: 'me', now: () => clock })
  sugg = createSuggestionStore(db, { now: () => Date.parse(clock) })
  const base = { extraFields: [], addToTop: true, deleteDoneAfterWeeks: null }
  await db.lists.bulkAdd([{ id: 'shop', name: 'Shop', listType: 'shopping', ...base }, { id: 'todo', name: 'To do', listType: 'todo', ...base }])
})

describe('suggestions of shopping lists', () => {
  it('adding an item remembers it with its fields; adding again counts up', async () => {
    await store.add('shop', { title: 'Milch', attrs: { quantity: 2, unit: 'l', category: 'Milch & Käse' }, icon: 'milk' })
    clock = '2026-11-25T12:00:00.000Z'
    await store.add('shop', { title: ' milch', attrs: { quantity: 3 } })
    expect(await sugg.forList('shop')).toEqual([
      { id: suggestionId('shop', 'Milch'), listId: 'shop', name: 'milch', quantity: 3, category: 'Milch & Käse', icon: 'milk', uses: 2, lastUsedAt: Date.parse(clock) },
    ])
  })

  it('a changed icon or category is remembered at once, without counting as a use; other changes are left alone', async () => {
    const t = await store.add('shop', { title: 'Skyr', attrs: { category: 'Vorrat' } })
    await store.update(t.id, { icon: 'bowl-spoon' })
    await store.update(t.id, { attrs: { category: 'Milch & Käse' } })
    await sugg.edit(suggestionId('shop', 'Skyr'), { quantity: 4 })
    await store.update(t.id, { attrs: { category: 'Milch & Käse', link: 'https://example.org' } })
    expect((await sugg.forList('shop'))[0]).toMatchObject({ icon: 'bowl-spoon', category: 'Milch & Käse', quantity: 4, uses: 1 })
    await store.update(t.id, { icon: undefined })
    expect((await sugg.forList('shop'))[0]).not.toHaveProperty('icon')
    await sugg.forget(suggestionId('shop', 'Skyr'))
    await store.update(t.id, { icon: 'milk' })
    expect(await sugg.forList('shop')).toEqual([])
  })

  it('ticking counts as a use, unticking does not', async () => {
    const t = await store.add('shop', { title: 'Brot' })
    await store.setDone(t.id, true)
    await store.setDone(t.id, false)
    expect((await sugg.forList('shop'))[0].uses).toBe(2)
  })

  it('other lists and subtasks are not remembered', async () => {
    await store.add('todo', { title: 'Call' })
    const p = await store.add('shop', { title: 'Parent' })
    await store.add('shop', { title: 'Child', parentId: p.id })
    expect((await sugg.forList('shop')).map((s) => s.name)).toEqual(['Parent'])
    expect(await sugg.forList('todo')).toEqual([])
  })

  it('suggestions outlive their tasks; forgetting one starts it again at 1', async () => {
    const t = await store.add('shop', { title: 'Eier' })
    await store.remove(t.id)
    const [s] = await sugg.forList('shop')
    expect(s.name).toBe('Eier')
    await sugg.forget(s.id)
    expect(await sugg.forList('shop')).toEqual([])
    await store.add('shop', { title: 'Eier' })
    expect((await sugg.forList('shop'))[0].uses).toBe(1)
  })

  it('correcting a name joins it with the right one and renames the item, so ticking it does not bring the typo back', async () => {
    await store.add('shop', { title: 'Milch', attrs: { unit: 'l' } })
    const typo = await store.add('shop', { title: 'Mlich', attrs: { quantity: 2 } })
    const id = await sugg.edit(suggestionId('shop', 'Mlich'), { name: 'Milch' })
    expect(await sugg.forList('shop')).toEqual([{ id, listId: 'shop', name: 'Milch', quantity: 2, uses: 2, lastUsedAt: Date.parse(clock) }])
    await store.setDone(typo.id, true)
    expect((await sugg.forList('shop')).map((s) => [s.name, s.uses])).toEqual([['Milch', 3]])
  })

  it('correcting a detail keeps the row; undefined removes the detail', async () => {
    await store.add('shop', { title: 'Brot', attrs: { quantity: 2, category: 'Vorrat' } })
    const id = await sugg.edit(suggestionId('shop', 'Brot'), { category: 'Baby', quantity: undefined })
    expect(await sugg.forList('shop')).toEqual([{ id, listId: 'shop', name: 'Brot', category: 'Baby', uses: 1, lastUsedAt: Date.parse(clock) }])
  })

  it('forget all hides every suggestion of that list only', async () => {
    await store.add('shop', { title: 'A' })
    await store.add('shop', { title: 'B' })
    await db.suggestions.put({ id: 'other:x', listId: 'other', name: 'X', uses: 1, lastUsedAt: 0 })
    await sugg.forgetAll('shop')
    expect(await sugg.forList('shop')).toEqual([])
    expect(await sugg.forList('other')).toHaveLength(1)
  })
})

describe('first fill', () => {
  async function oldTasks() {
    // Tasks from before suggestions existed: written straight to the table.
    await db.tasks.bulkAdd([
      { id: '1', listId: 'shop', parentId: null, title: 'Milch', done: true, doneAt: '2026-11-01T00:00:00Z', position: 'a0', attrs: { quantity: 1 } },
      { id: '2', listId: 'shop', parentId: null, title: 'milch', done: false, position: 'a1', attrs: { quantity: 2 }, createdAt: '2026-11-10T00:00:00Z' },
    ])
  }

  it('builds suggestions from the existing tasks once, then the add counts on top', async () => {
    await oldTasks()
    await store.add('shop', { title: 'Brot' })
    const all = await sugg.forList('shop')
    expect(all.find((s) => s.name === 'milch')).toMatchObject({ uses: 2, quantity: 2 })
    expect(all.find((s) => s.name === 'Brot')?.uses).toBe(1)
    await sugg.ensureFilled('shop')
    expect((await sugg.forList('shop')).find((s) => s.name === 'milch')?.uses).toBe(2)
  })

  it('ticking an old task fills first, so the history is not lost', async () => {
    await oldTasks()
    await store.setDone('2', true)
    expect((await sugg.forList('shop')).find((s) => s.name === 'milch')?.uses).toBe(3)
  })

  it('does not fill a list that already has suggestions (another device did)', async () => {
    await oldTasks()
    await db.suggestions.put({ id: suggestionId('shop', 'Milch'), listId: 'shop', name: 'Milch', uses: 7, lastUsedAt: 1 })
    await sugg.ensureFilled('shop')
    expect(await sugg.forList('shop')).toMatchObject([{ uses: 7 }])
  })
})

describe('duplicates', () => {
  it('finds an item by normalized title and reopens a done one with the new quantity', async () => {
    const t = await store.add('shop', { title: 'Milch', attrs: { quantity: 1, unit: 'l' } })
    await store.setDone(t.id, true)
    expect((await store.duplicateOf('shop', '  MILCH'))?.id).toBe(t.id)
    await store.reopen(t.id, { quantity: 4 })
    expect(await db.tasks.get(t.id)).toMatchObject({ done: false, attrs: { quantity: 4, unit: 'l' } })
    expect((await db.tasks.get(t.id))?.doneAt).toBeUndefined()
    expect(await store.duplicateOf('shop', 'Butter')).toBeUndefined()
  })
})
