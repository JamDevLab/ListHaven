import { expect, it } from 'vitest'
import type { Task } from '../tasks/task'
import { arrangeTasks } from './arrange'
import { board, shopping, todo } from './builtin'
import { addCategory, categoriesOf, withOwn } from './categories'

const category = (own?: Parameters<typeof categoriesOf>[0]) => withOwn(shopping, { categories: own }).fields.find((f) => f.key === 'category')

it('has the categories of the list type until the list has its own', () => {
  expect(categoriesOf().map((c) => c.id)).toContain('Vorrat')
  expect(withOwn(shopping, {})).toBe(shopping)
  expect(category([{ id: 'Vorrat' }, { id: 'Baby', name: 'Kids' }])).toMatchObject({ options: ['Vorrat', 'Baby'], optionLabels: { Vorrat: { en: 'Pantry' }, Baby: { en: 'Kids' } } })
  expect(category([])).toBeUndefined()
})

it('does not touch other list types, and still gives a board its columns', () => {
  expect(withOwn(todo, { categories: [{ id: 'x' }] })).toBe(todo)
  expect(withOwn(board, { columns: [{ id: 'doing' }, { id: 'done' }] }).fields[0].options).toEqual(['doing'])
})

it('uses the name as the id, but never one that is taken', () => {
  expect(addCategory([{ id: 'Baby', name: 'Kids' }], 'Baby')).toEqual([{ id: 'Baby', name: 'Kids' }, { id: 'Baby 2', name: 'Baby' }])
})

it('shows items of a deleted category without a group', () => {
  const task = { id: 't', listId: 'l', parentId: null, title: 'Milk', done: false, position: 'a0', attrs: { category: 'Vorrat' } } as unknown as Task
  for (const categories of [[], [{ id: 'Baby' }]]) expect(arrangeTasks([task], withOwn(shopping, { categories })).sections.map((s) => s.group)).toEqual([null])
})
