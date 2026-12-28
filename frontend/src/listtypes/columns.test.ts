import { expect, it } from 'vitest'
import { board, todo } from './builtin'
import { addColumn, columnsOf, MAX_BOARD_COLUMNS, withColumns } from './columns'

const ids = (own?: Parameters<typeof columnsOf>[0]) => columnsOf(own).map((c) => c.id)

it('has the columns of the list type until the list has its own; done is always there and last', () => {
  expect(ids()).toEqual(['open', 'doing', 'done'])
  expect(ids([{ id: 'done', name: 'Shipped' }])).toEqual(['open', 'doing', 'done'])
  expect(ids([{ id: 'done' }, { id: 'x', name: 'X' }, { id: 'x', name: 'Again' }])).toEqual(['x', 'done'])
})

it('puts own columns into the board type and leaves other types alone', () => {
  const type = withColumns(board, [{ id: 'doing' }, { id: 'open', name: 'Ideas' }, { id: 'done', name: 'Shipped' }])
  expect(type.fields[0].options).toEqual(['doing', 'open'])
  expect(type.fields[0].optionLabels).toMatchObject({ doing: { de: 'In Arbeit' }, open: { en: 'Ideas' } })
  expect(type.doneLabel).toEqual({ en: 'Shipped' })
  expect(type.fields[0].optionLabels!.open).toEqual({ en: 'Ideas' })
  expect(withColumns(todo, [{ id: 'x', name: 'X' }])).toBe(todo)
})

it('adds a column before done, up to the limit', () => {
  let columns = columnsOf()
  for (const name of ['A', 'B', 'C', 'D']) columns = addColumn(columns, name)
  expect(columns).toHaveLength(MAX_BOARD_COLUMNS)
  expect(columns.map((c) => c.name ?? c.id)).toEqual(['open', 'doing', 'A', 'B', 'C', 'done'])
})
