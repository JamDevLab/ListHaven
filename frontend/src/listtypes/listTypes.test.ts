import { describe, expect, it } from 'vitest'
import { media } from './builtin'
import { fieldsFor, validateListType, type ListType } from './listTypes'

const valid: ListType = {
  id: 'packing',
  name: { en: 'Packing list', de: 'Packliste' },
  labels: { task: { en: 'Item', de: 'Teil' }, newTask: { en: 'Add item', de: 'Teil hinzufügen' } },
  fields: [
    { key: 'bag', kind: 'choice', label: { en: 'Bag', de: 'Tasche' }, options: ['Koffer', 'Rucksack'], quickAdd: true },
    { key: 'count', kind: 'number', label: { en: 'Count', de: 'Anzahl' } },
  ],
  groupBy: 'bag',
}

const codes = (type: ListType) => validateListType(type).map((e) => e.code)

describe('validateListType', () => {
  it('accepts a valid definition', () => {
    expect(validateListType(valid)).toEqual([])
  })

  it('rejects an unknown field kind', () => {
    const type = { ...valid, fields: [{ key: 'x', kind: 'colour', label: { en: 'X' } }] } as unknown as ListType
    expect(codes({ ...type, groupBy: undefined })).toEqual(['unknown-kind'])
  })

  it('rejects duplicate field keys', () => {
    const type = { ...valid, fields: [...valid.fields, { key: 'count', kind: 'text', label: { en: 'Again' } }] } as ListType
    expect(codes(type)).toEqual(['duplicate-key'])
  })

  it('rejects field keys that clash with base task fields', () => {
    const type = { ...valid, fields: [...valid.fields, { key: 'title', kind: 'text', label: { en: 'Title' } }] } as ListType
    expect(codes(type)).toEqual(['reserved-key'])
  })

  it('rejects a choice field without options', () => {
    const type = { ...valid, fields: [{ ...valid.fields[0], options: [] }, valid.fields[1]] }
    expect(codes(type)).toEqual(['choice-without-options'])
  })

  it('rejects groupBy pointing to a missing field', () => {
    expect(codes({ ...valid, groupBy: 'colour' })).toEqual(['group-by-unknown-field'])
  })

  it('rejects groupBy pointing to a field that is not a choice', () => {
    expect(codes({ ...valid, groupBy: 'count' })).toEqual(['group-by-not-choice'])
  })

  it('requires an English name and labels as the fallback language', () => {
    expect(codes({ ...valid, name: { de: 'Packliste' } })).toEqual(['missing-english'])
  })
})

describe('fieldsFor', () => {
  const keys = (fields: { key: string }[]) => fields.map((f) => f.key)

  it('gives a list the fields of its type plus its own extra fields', () => {
    const price = { key: 'price', kind: 'number', label: { en: 'Price' } } as const
    expect(keys(fieldsFor(valid, { extraFields: [price] }))).toEqual(['bag', 'count', 'price', 'link'])
  })

  it('puts quick-add fields first and keeps the order otherwise', () => {
    const store = { key: 'store', kind: 'text', label: { en: 'Store' }, quickAdd: true } as const
    const note = { key: 'where', kind: 'text', label: { en: 'Where' } } as const
    expect(keys(fieldsFor(valid, { extraFields: [note, store] }))).toEqual(['bag', 'store', 'count', 'where', 'link'])
  })

  it('ignores an extra field that reuses a key of the list type', () => {
    const clash = { key: 'count', kind: 'text', label: { en: 'Count as text' } } as const
    const fields = fieldsFor(valid, { extraFields: [clash] })
    expect(fields.find((f) => f.key === 'count')?.kind).toBe('number')
    expect(keys(fields)).toEqual(['bag', 'count', 'link'])
    expect(keys(fieldsFor(media, {})).filter((k) => k === 'link')).toHaveLength(1)
  })
})
