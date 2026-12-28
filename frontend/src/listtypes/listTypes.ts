// List types are data, not code (docs/adr/0001-list-types-are-data.md).
// A list type describes labels, extra fields and grouping; every list is still a list of tasks.

/** Text in several languages; `en` is the fallback and must be present. */
export type Text = Partial<Record<string, string>> & { en?: string }

export const FIELD_KINDS = ['text', 'number', 'choice', 'date', 'link'] as const
export type FieldKind = (typeof FIELD_KINDS)[number]

export interface FieldDef {
  /** Key of the value in `task.attrs`. */
  key: string
  kind: FieldKind
  label: Text
  /** Options of a `choice` field, in display order. */
  options?: string[]
  /** Display text of options whose stored value is not meant to be shown as is. */
  optionLabels?: Record<string, Text>
  /** Shown first when adding a task. */
  quickAdd?: boolean
}

export interface ListType {
  id: string
  name: Text
  labels: { task: Text; newTask: Text }
  fields: FieldDef[]
  /** Tasks show an icon (picked from the title or chosen by the user). */
  icons?: boolean
  /** Key of a `choice` field to group tasks by. */
  groupBy?: string
  /** Shows the groups and the done tasks as columns, also empty ones. Tasks without a group are in the first. */
  board?: boolean
  /** Shows the tasks as tiles with their photo, and several photos can be added at once. */
  photoTiles?: boolean
  /** The add dialog completes names and offers often bought items from the list's own history. */
  suggestions?: boolean
  /** Module "reset": done tasks become open again, by hand (`manual`) or when the day / week changes. */
  reset?: ResetKind
  /** Done tasks keep their place in the list, shown ticked, instead of moving to the done section. */
  doneInPlace?: boolean
  /** Title of the done section; `{n}` is replaced by the number of tasks. */
  doneLabel?: Text
}

export const RESET_KINDS = ['manual', 'daily', 'weekly'] as const
export type ResetKind = (typeof RESET_KINDS)[number]

export type ListTypeError = { code: string; field?: string }

/** Base task fields; extra fields may not reuse these keys. */
const RESERVED_KEYS = new Set(['id', 'title', 'done', 'note', 'due', 'position', 'parent', 'starred', 'icon'])

export function validateListType(type: ListType): ListTypeError[] {
  const errors: ListTypeError[] = []
  const texts = [type.name, type.labels.task, type.labels.newTask, ...type.fields.map((f) => f.label)]
  if (texts.some((text) => !text.en)) errors.push({ code: 'missing-english' })

  const seen = new Set<string>()
  for (const field of type.fields) {
    if (!FIELD_KINDS.includes(field.kind)) errors.push({ code: 'unknown-kind', field: field.key })
    if (RESERVED_KEYS.has(field.key)) errors.push({ code: 'reserved-key', field: field.key })
    else if (seen.has(field.key)) errors.push({ code: 'duplicate-key', field: field.key })
    if (field.kind === 'choice' && !field.options?.length) errors.push({ code: 'choice-without-options', field: field.key })
    seen.add(field.key)
  }

  if (type.reset !== undefined && !RESET_KINDS.includes(type.reset)) errors.push({ code: 'unknown-reset' })

  if (type.board && !type.groupBy) errors.push({ code: 'board-without-group-by' })

  if (type.groupBy !== undefined) {
    const target = type.fields.find((f) => f.key === type.groupBy)
    if (!target) errors.push({ code: 'group-by-unknown-field', field: type.groupBy })
    else if (target.kind !== 'choice') errors.push({ code: 'group-by-not-choice', field: type.groupBy })
  }
  return errors
}

/** Every task can have a link; a list type or a list that defines the key itself keeps its own field. */
const LINK: FieldDef = { key: 'link', kind: 'link', label: { en: 'Link', de: 'Link' } }

/**
 * Fields a list shows: those of its list type, its own extra fields and the link, quick-add fields first.
 * An extra field reusing a key of the list type is ignored (the type wins), so a synced list never breaks the view.
 */
export function fieldsFor(type: ListType, list: { extraFields?: FieldDef[] }): FieldDef[] {
  const typeKeys = new Set(type.fields.map((f) => f.key))
  const all = [...type.fields, ...(list.extraFields ?? []).filter((f) => !typeKeys.has(f.key))]
  if (!all.some((f) => f.key === LINK.key)) all.push(LINK)
  return [...all.filter((f) => f.quickAdd), ...all.filter((f) => !f.quickAdd)]
}
