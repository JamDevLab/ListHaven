import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { arrangeTasks } from '../listtypes/arrange'
import { media } from '../listtypes/builtin'
import { createSuggestionStore } from '../tasks/suggestionStore'
import { createTaskStore } from '../tasks/taskStore'
import { addPlanned, writePlan } from './plan'
import { isTaken, parseEntries, parseLines } from './text'

const titles = (text: string) => parseLines(text).map((x) => x.title)

it('makes one entry of each line, without bullets, numbers and empty lines', () => {
  expect(titles('1. Iron Man\r\n2) Thor\n\n- Loki\n  • WandaVision \n* Hulk\n-\n')).toEqual(['Iron Man', 'Thor', 'Loki', 'WandaVision', 'Hulk'])
})

it('keeps numbers that belong to the title', () => {
  const own = ['12 Monkeys', '2001: A Space Odyssey', '300', '1917', '3.5 mm plug', '-5 degrees']
  expect(titles(own.join('\n'))).toEqual(own)
})

it('reads ticked boxes', () => {
  expect(parseLines('- [x] Seen\n- [ ] Open\n[X] Also seen').map((x) => [x.title, x.done])).toEqual([['Seen', true], ['Open', false], ['Also seen', true]])
})

it('writes them in their order into a list of the wanted type', async () => {
  const db = new ListHavenDB('import-text')
  const names = Array.from({ length: 120 }, (_, i) => `Part ${i}`)
  const [listId] = await writePlan(db, { lists: [{ name: 'Saga', tasks: parseLines(names.join('\n')) }] }, 'me', { listType: 'media', grouped: false }, { pinned: true })
  expect(await db.lists.get(listId)).toMatchObject({ name: 'Saga', listType: 'media', grouped: false })
  expect(await db.listMembers.get([listId, 'me'])).toMatchObject({ pinned: true })
  const { sections } = arrangeTasks(await db.tasks.toArray(), media)
  expect(sections.flatMap((s) => s.tasks.map((n) => n.task.title))).toEqual(names)
})

it('takes links and quotation marks out of the title and leaves headings out', () => {
  const lines = parseLines(`Phase 2 des MCU

* „[Iron Man 3](https://www.kino.de/film/iron-man-3-2013/)“ (2013)
* „Daredevil“ Staffel 1 (2015; Netflix-Serie)
* [Thor](https://en.wikipedia.org/wiki/Thor_(film))
* Loki https://example.org/loki`)
  expect(lines.map((x) => [x.title, x.attrs?.link, x.heading])).toEqual([
    ['Phase 2 des MCU', undefined, true],
    ['Iron Man 3 (2013)', 'https://www.kino.de/film/iron-man-3-2013/', false],
    ['Daredevil Staffel 1 (2015; Netflix-Serie)', undefined, false],
    ['Thor', 'https://en.wikipedia.org/wiki/Thor_(film)', false],
    ['Loki', 'https://example.org/loki', false],
  ])
  expect(lines.filter((x) => isTaken(x, { 'Phase 2 des MCU': true, Thor: false }, new Set(['loki']))).map((x) => x.title)).toEqual(['Phase 2 des MCU', 'Iron Man 3 (2013)', 'Daredevil Staffel 1 (2015; Netflix-Serie)'])
})

it('takes no line for a heading when most have no bullet, and no other address for a link', () => {
  expect(parseLines('Milk\nBread\n- Eggs').some((x) => x.heading)).toBe(false)
  expect(parseLines('[Click](javascript:alert(1))')[0]).toMatchObject({ title: '[Click](javascript:alert(1))' })
  expect(parseLines('[Click](javascript:alert(1))')[0].attrs).toBeUndefined()
})

it('reads quantities only for lists that have them', () => {
  expect(parseLines('- 1/2 kg Flour', ['kg'])[0]).toMatchObject({ title: 'Flour', attrs: { quantity: 0.5, unit: 'kg' } })
  expect(parseLines('- 12 Monkeys')[0]).toMatchObject({ title: '12 Monkeys' })
})

it('adds them below the tasks of a list, in order, and one undo removes them all', async () => {
  const db = new ListHavenDB('import-into')
  const [listId] = await writePlan(db, { lists: [{ name: 'Saga', tasks: parseLines('First\nSecond') }] }, 'me')
  const names = async () => (await createTaskStore(db, { userId: 'me' }).tasksOf(listId)).sort((a, b) => (a.position < b.position ? -1 : 1)).map((x) => x.title)
  const undo = await addPlanned(db, listId, parseLines('Third\n[Fourth](https://example.org/4)'), 'me', { assignee: 'me' })
  expect(await names()).toEqual(['First', 'Second', 'Third', 'Fourth'])
  expect((await db.tasks.toArray()).find((x) => x.title === 'Fourth')?.attrs).toEqual({ assignee: 'me', link: 'https://example.org/4' })
  await undo()
  expect(await names()).toEqual(['First', 'Second'])
})

it('opens a done item of a shopping list again instead of adding it twice, and undo ticks it', async () => {
  const db = new ListHavenDB('import-shopping')
  const [listId] = await writePlan(db, { lists: [{ name: 'Shop', tasks: parseLines('[x] Milk\nBread') }] }, 'me', { listType: 'shopping' })
  const store = createSuggestionStore(db)
  const undo = await addPlanned(db, listId, parseLines('2 l milk\nEggs', ['l']), 'me', {}, store)
  const all = () => createTaskStore(db, { userId: 'me' }).tasksOf(listId)
  expect((await all()).map((x) => [x.title, x.done]).sort()).toEqual([['Bread', false], ['Eggs', false], ['Milk', false]])
  expect((await all()).find((x) => x.title === 'Milk')?.attrs).toEqual({ quantity: 2, unit: 'l' })
  expect((await store.forList(listId)).map((x) => x.name)).toContain('Eggs')
  await undo()
  const milk = (await all()).find((x) => x.title === 'Milk')
  expect(milk).toMatchObject({ done: true, doneBy: 'me', attrs: {} })
  expect((await all()).map((x) => x.title).sort()).toEqual(['Bread', 'Milk'])
})

it('reads the text of a CSV file as its table, and a list that only has commas as lines', () => {
  const imdb = 'Position,Const,Description,Title,Original Title,URL,Title Type\n1,tt0371746,"First, really",Iron Man,Iron Man,https://www.imdb.com/title/tt0371746,Movie\n2,tt0800080,,"The\nHulk",,not a link at all,Movie\n'
  expect(parseEntries(imdb)).toMatchObject([
    { title: 'Iron Man', note: 'First, really', attrs: { link: 'https://www.imdb.com/title/tt0371746' }, heading: false },
    { title: 'The Hulk', note: 'not a link at all' },
  ])
  expect(parseEntries('Titel\tJahr\n2 kg Mehl\t2020', ['kg'])).toMatchObject([{ title: 'Mehl', attrs: { quantity: 2, unit: 'kg' } }])
  expect(parseEntries('title;list\nA;Home\nB;Work').map((x) => [x.title, x.tags])).toEqual([['A', ['Home']], ['B', ['Work']]])
  expect(parseEntries('Milk, Bread\nEggs').map((x) => x.title)).toEqual(['Milk, Bread', 'Eggs'])
})

it('adds date, note, star, tags and subtasks of a table; a subtask whose task is left out stands alone', async () => {
  const db = new ListHavenDB('import-table')
  const [listId] = await writePlan(db, { lists: [{ name: 'Home', tasks: [{ ...parseLines('Old')[0], tags: ['Urgent'] }] }] }, 'me')
  const lines = parseEntries('TYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,DATE\ntask,Call @urgent @phone,Ask Tim,1,1,2030-01-02\ntask,Number,,4,2,\ntask,Left out,,4,1,\ntask,Alone,,4,2,\n')
  const undo = await addPlanned(db, listId, lines.filter((x) => x.title !== 'Left out'), 'me')
  const all = () => createTaskStore(db, { userId: 'me' }).tasksOf(listId)
  const find = async (title: string) => (await all()).find((x) => x.title === title)!
  const tags = (await db.lists.get(listId))!.tags!
  expect(tags.map((x) => x.name)).toEqual(['Urgent', 'phone'])
  const call = await find('Call')
  expect(call).toMatchObject({ note: 'Ask Tim', dueDate: '2030-01-02', parentId: null, attrs: { tags: tags.map((x) => x.id) } })
  expect(await db.taskStars.get([call.id, 'me'])).toBeDefined()
  expect((await find('Number')).parentId).toBe(call.id)
  expect((await find('Alone')).parentId).toBeNull()
  await undo()
  expect((await all()).map((x) => x.title)).toEqual(['Old'])
  const [other] = await writePlan(db, { lists: [{ name: 'New', tasks: lines.filter((x) => x.title === 'Alone') }] }, 'me')
  expect(await db.tasks.where('listId').equals(other).toArray()).toMatchObject([{ title: 'Alone', parentId: null }])
})

it('reads the kind of entry of a table for lists that have one', () => {
  const kind = media.fields.find((f) => f.key === 'kind')
  const csv = 'Title,Title Type\nIron Man,Movie\nLoki,TV Mini Series\nDune,Buch\nWerewolf by Night,TV Special\n'
  expect(parseEntries(csv, undefined, kind).map((x) => x.attrs?.kind)).toEqual(['film', 'series', 'book', undefined])
  expect(parseEntries(csv)[0].attrs).toBeUndefined()
})
