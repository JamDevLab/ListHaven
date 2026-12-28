import { describe, expect, it } from 'vitest'
import { board, builtinListTypes, media, packing } from './builtin'
import { validateListType } from './listTypes'

describe('built-in list types', () => {
  it('are todo, shopping, checklist, routine, packing, media, collection and board', () => {
    expect(builtinListTypes.map((t) => t.id)).toEqual(['todo', 'shopping', 'checklist', 'routine', 'packing', 'media', 'collection', 'board'])
  })

  it.each(builtinListTypes)('$id is a valid definition', (type) => {
    expect(validateListType(type)).toEqual([])
  })

  it('packing, media and board options have English and German labels', () => {
    for (const type of [packing, media, board]) {
      for (const f of type.fields.filter((f) => f.kind === 'choice')) {
        for (const o of f.options!) expect(f.optionLabels?.[o], `${type.id}.${f.key}.${o}`).toMatchObject({ en: expect.any(String), de: expect.any(String) })
      }
    }
  })
})
