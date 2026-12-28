// The columns of one board (`lists.columns`). Without own ones a board has those of its list type.
import { DONE_COLUMN } from './arrange'
import { board } from './builtin'
import type { ListType } from './listTypes'

/** `id` is the stored group value of a task. Without a name the list type's label is shown, in the user's language. */
export interface Column {
  id: string
  name?: string
}

/** Including the done column. */
export const MAX_BOARD_COLUMNS = 6

const defaults: Column[] = board.fields.find((f) => f.key === board.groupBy)!.options!.map((id) => ({ id }))

/** The columns in display order. The done column stands for the check mark, so there is always one and it is last. */
export function columnsOf(own: Column[] = []): Column[] {
  const open = own.filter((c, i) => c.id !== DONE_COLUMN && own.findIndex((x) => x.id === c.id) === i)
  return [...(open.length ? open : defaults), own.find((c) => c.id === DONE_COLUMN) ?? { id: DONE_COLUMN }]
}

/** The list type with the list's own columns as its groups. */
export function withColumns(type: ListType, own?: Column[]): ListType {
  if (!type.board || !own) return type
  const columns = columnsOf(own)
  const done = columns.pop()!
  const names = Object.fromEntries(columns.flatMap((c) => (c.name ? [[c.id, { en: c.name }]] : [])))
  return {
    ...type,
    doneLabel: done.name ? { en: done.name } : type.doneLabel,
    fields: type.fields.map((f) => (f.key === type.groupBy ? { ...f, options: columns.map((c) => c.id), optionLabels: { ...f.optionLabels, ...names } } : f)),
  }
}

/** Adds a column before the done column. */
export const addColumn = (columns: Column[], name: string): Column[] =>
  columns.length < MAX_BOARD_COLUMNS ? [...columns.slice(0, -1), { id: crypto.randomUUID(), name }, columns.at(-1)!] : columns
