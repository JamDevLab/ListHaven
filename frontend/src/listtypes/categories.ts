// The categories of one shopping list (`lists.categories`). Without own ones a list has those of its list type.
import type { List } from '../db/db'
import { shopping } from './builtin'
import { withColumns, type Column } from './columns'
import type { ListType } from './listTypes'

/** `id` is the stored value of an item. Without a name the list type's label is shown, in the user's language. */
export type Category = Column

/** The categories a list has; their order is `lists.categoryOrder`. An empty list means the user deleted all. */
export const categoriesOf = (own?: Category[]): Category[] =>
  own ?? shopping.fields.find((f) => f.key === shopping.groupBy)!.options!.map((id) => ({ id }))

/** The id is the name, readable for CalDAV and add-ons, unless a renamed category already has it. */
export function addCategory(categories: Category[], name: string): Category[] {
  let id = name
  while (categories.some((c) => c.id === id)) id += ' 2'
  return [...categories, { id, name }]
}

/** The list type with what the list itself defines: columns of a board, categories of a shopping list. */
export function withOwn(type: ListType, list?: Pick<List, 'columns' | 'categories'>): ListType {
  if (!type.suggestions || !list?.categories) return withColumns(type, list?.columns)
  const own = list.categories
  const names = Object.fromEntries(own.flatMap((c) => (c.name ? [[c.id, { en: c.name }]] : [])))
  return {
    ...type,
    fields: type.fields
      .map((f) => (f.key === type.groupBy ? { ...f, options: own.map((c) => c.id), optionLabels: { ...f.optionLabels, ...names } } : f))
      .filter((f) => f.key !== type.groupBy || own.length > 0),
  }
}
