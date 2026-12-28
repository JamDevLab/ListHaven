import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { decodeCsv, parseCsvTasks } from './csv'
import { writePlan } from './plan'

const NOW = new Date(2026, 11, 27, 12)
const plan = (text: string, name = 'Haushalt.csv') => parseCsvTasks(text, name, NOW)

const TODOIST = `\uFEFFTYPE,CONTENT,DESCRIPTION,PRIORITY,INDENT,AUTHOR,RESPONSIBLE,DATE,DATE_LANG,TIMEZONE
meta,view_style=board,,,,,,,,
task,Call the plumber @home @urgent,"Ask for ""Tim"",
second floor",1,1,Evan (1),,2026-12-31 16:00,en,Europe/Berlin
note,His number: 123,,,,,,,,
task,Buy a seal,,4,2,Evan (1),,,,
task,Measure it,,4,3,Evan (1),,,,
,,,,,,,,,
section,Garden,,,,,,,,
task,Water plants,,4,1,Evan (1),,every 3 days,en,Europe/Berlin
`

it('reads a Todoist project: labels and sections become tags, comments and unknown dates go into the note', () => {
  const { lists, report } = plan(TODOIST, 'Home [2203306141].csv')
  expect(report).toMatchObject({ lists: 1, tasks: 4, skipped: 0 })
  expect(lists[0].name).toBe('Home')
  const [call, seal, measure, water] = lists[0].tasks
  expect(call).toMatchObject({ title: 'Call the plumber', tags: ['home', 'urgent'], note: 'Ask for "Tim",\nsecond floor\n\nHis number: 123', starred: true, dueDate: '2026-12-31', dueTime: '16:00', parentKey: null })
  expect([seal.parentKey, measure.parentKey]).toEqual([call.key, call.key]) // one level of subtasks
  expect(water).toMatchObject({ title: 'Water plants', tags: ['Garden'], note: 'every 3 days', starred: false, parentKey: null })
  expect(water.dueDate).toBeUndefined()
})

it('a deadline is the due date when there is no other, an address in a title is no label', () => {
  const [a, b] = plan('TYPE,CONTENT,DATE,DEADLINE\ntask,Tax,,2027-05-31\ntask,Write to me@example.org,2027-01-02,2027-01-05\n').lists[0].tasks
  expect(a).toMatchObject({ title: 'Tax', dueDate: '2027-05-31' })
  expect(b).toMatchObject({ title: 'Write to me@example.org', dueDate: '2027-01-02', note: 'Deadline: 2027-01-05' })
})

it('reads any table with a title column, German headings and semicolons too', () => {
  const { lists, report } = plan('Liste;Titel;Notiz;Fällig;Uhrzeit;Erledigt;Tags\nBüro;Bericht;"a;b";31.12.2026;9:30;nein;eilig, Q4\nBüro;Alt;;01.02.2020;;ja;\nHaus;Fenster;;irgendwann;;;\nHaus;;leer;;;;\n')
  expect(lists.map((l) => l.name)).toEqual(['Büro', 'Haus'])
  expect(lists[0].tasks).toMatchObject([
    { title: 'Bericht', note: 'a;b', dueDate: '2026-12-31', dueTime: '09:30', done: false, tags: ['eilig', 'Q4'] },
    { title: 'Alt', dueDate: '2020-02-01', done: true },
  ])
  expect(lists[1].tasks).toMatchObject([{ title: 'Fenster', note: 'irgendwann' }])
  expect(report).toMatchObject({ lists: 2, tasks: 3, skipped: 1 })
})

it('without a list column the file name is the list, and other files are refused', () => {
  expect(plan('title\nMilk\n').lists).toMatchObject([{ name: 'Haushalt', tasks: [{ title: 'Milk' }] }])
  expect(() => plan('a,b\n1,2\n')).toThrow()
  expect(() => plan('')).toThrow()
})

it('reads the encoding older Excel versions write', () => {
  expect(decodeCsv(new Uint8Array([0x4d, 0xfc, 0x6c, 0x6c]))).toBe('Müll')
  expect(decodeCsv(new TextEncoder().encode('Müll'))).toBe('Müll')
})

it('writes tags to the list and its tasks', async () => {
  const db = new ListHavenDB('import-csv')
  const [listId] = await writePlan(db, plan(TODOIST), 'me')
  const tags = (await db.lists.get(listId))!.tags!
  expect(tags.map((x) => x.name)).toEqual(['home', 'urgent', 'Garden'])
  const call = (await db.tasks.toArray()).find((x) => x.title === 'Call the plumber')!
  expect(call).toMatchObject({ attrs: { tags: [tags[0].id, tags[1].id] }, dueTime: '16:00' })
})
