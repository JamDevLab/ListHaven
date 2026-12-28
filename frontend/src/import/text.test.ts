import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { ListHavenDB } from '../db/db'
import { arrangeTasks } from '../listtypes/arrange'
import { media } from '../listtypes/builtin'
import { writePlan } from './plan'
import { parseLines } from './text'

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
