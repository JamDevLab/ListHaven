// The developer view: a task as JSON, and what may be changed in it. Ids, order, done state and history stay as they
// are: the rest of the app keeps them in step with each other.
import { isPhoto } from '../photos/photo'
import { parseRepeat } from './recurrence'
import type { Task } from './task'
import type { TaskChanges } from './taskStore'

type Check = (v: unknown) => boolean
const text: Check = (v) => typeof v === 'string'
const isDate: Check = (v) => typeof v === 'string' && /^\d{4}-\d\d-\d\d$/.test(v) && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString().startsWith(v)

/** Must be at least as strict as the server (sync/values.py): it refuses a wrong value of these. */
const EDITABLE: Record<string, Check> = {
  title: (v) => typeof v === 'string' && !!v.trim(),
  note: text,
  dueDate: isDate,
  dueTime: (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  rrule: (v) => typeof v === 'string' && !!parseRepeat(v),
  icon: text,
}
const ATTRS: Record<string, Check> = {
  quantity: (v) => typeof v === 'number' && Number.isFinite(v),
  unit: text,
  category: text,
  stage: text,
  link: text,
  davName: text,
  icalUid: text,
  tags: (v) => Array.isArray(v) && v.every(text),
  assignee: text,
  photo: isPhoto,
}
export const EDITABLE_FIELDS = [...Object.keys(EDITABLE), 'attrs']

export type JsonResult = { changes: TaskChanges } | { error: 'Json'; reason: string } | { error: 'Field' | 'Value'; field: string }

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v)

export function readTaskJson(raw: string, task: Task): JsonResult {
  let next: unknown
  try {
    next = JSON.parse(raw)
  } catch (e) {
    return { error: 'Json', reason: e instanceof Error ? e.message : String(e) }
  }
  if (!isObject(next)) return { error: 'Json', reason: '{ … }' }
  const old = task as unknown as Record<string, unknown>
  const changes: Record<string, unknown> = {}
  for (const field of new Set([...Object.keys(old), ...Object.keys(next)])) {
    if (JSON.stringify(old[field]) === JSON.stringify(next[field])) continue
    if (!EDITABLE_FIELDS.includes(field)) return { error: 'Field', field }
    const value = next[field]
    if (field === 'attrs') {
      if (!isObject(value)) return { error: 'Value', field }
      for (const [key, v] of Object.entries(value)) {
        if (v === null || !/^\w+$/.test(key) || (Object.hasOwn(ATTRS, key) && !ATTRS[key](v))) return { error: 'Value', field: `attrs.${key}` }
      }
    } else if (value === undefined ? field === 'title' : !EDITABLE[field](value)) return { error: 'Value', field }
    changes[field] = value
  }
  // A time or a repeat needs a due date.
  const due = 'dueDate' in changes ? changes.dueDate : task.dueDate
  for (const field of ['dueTime', 'rrule'] as const) if (!due && (field in changes ? changes[field] : task[field])) return { error: 'Value', field }
  return { changes: changes as TaskChanges }
}
