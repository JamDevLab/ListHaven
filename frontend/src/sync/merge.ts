// Last-writer-wins per field. Mirrors backend/listhaven/sync/merge.py.

export interface Stamped {
  value: unknown
  hlc: string
}
/** One change of one field; `attrs` keys are their own fields (`attrs.quantity`). */
export interface FieldChange extends Stamped {
  entity: string
  id: string
  field: string
}
/** Current winner per `entity/id/field`. */
export type FieldState = Map<string, Stamped>

/** True if `incoming` replaces `current`. Equal HLC means the same change again. */
export const wins = (current: Stamped | null | undefined, incoming: Stamped): boolean => !current || incoming.hlc > current.hlc

export const fieldKey = (c: Pick<FieldChange, 'entity' | 'id' | 'field'>): string => `${c.entity}/${c.id}/${c.field}`

/** Applies changes to `state` in place and returns the ones that won. */
export function applyChanges(state: FieldState, changes: FieldChange[]): FieldChange[] {
  return changes.filter((c) => {
    const key = fieldKey(c)
    if (!wins(state.get(key), c)) return false
    state.set(key, { value: c.value, hlc: c.hlc })
    return true
  })
}
