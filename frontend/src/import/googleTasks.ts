// One-time import of a Google Takeout `Tasks.json`. The format is assumed from the Google Tasks API
// until a real export has been checked.
import { MAX_TEXT, type ImportPlan, type PlannedTask } from './plan'

// Fields that are mapped, or carry nothing worth keeping (ids and API bookkeeping).
const KNOWN = new Set(['kind', 'id', 'title', 'notes', 'status', 'due', 'completed', 'parent', 'position', 'updated',
  'deleted', 'hidden', 'starred', 'selfLink', 'etag', 'webViewLink'])

type Raw = Record<string, unknown>
const isObject = (v: unknown): v is Raw => typeof v === 'object' && v !== null && !Array.isArray(v)
const str = (v: unknown) => (typeof v === 'string' ? v : undefined)

export function parseGoogleTasks(json: unknown): ImportPlan {
  if (!isObject(json) || !Array.isArray(json.items) || !json.items.every(isObject)) {
    throw new Error('Not a Google Tasks export (Tasks.json from Google Takeout)')
  }
  const report: ImportPlan['report'] = { lists: 0, tasks: 0, skipped: 0, unmapped: {} }
  const lists = json.items.map((list) => {
    const items = (Array.isArray(list.items) ? list.items : []).filter(isObject)
    const kept = new Map<string, Raw>()
    items.forEach((t, i) => {
      for (const field of Object.keys(t)) if (!KNOWN.has(field)) report.unmapped[field] = (report.unmapped[field] ?? 0) + 1
      if (t.deleted === true || !str(t.title)?.trim()) report.skipped++
      else kept.set(str(t.id) ?? `#${i}`, t)
    })
    // One level only: a task is top-level unless its parent was imported; a parent must be top-level itself.
    const isTop = (t: Raw) => !kept.has(str(t.parent) ?? '')
    const parentOf = (t: Raw) => (!isTop(t) && isTop(kept.get(str(t.parent)!)!) ? str(t.parent)! : null)
    const entries = [...kept]
    const byPosition = (a: [string, Raw], b: [string, Raw]) => (str(a[1].position) ?? '').localeCompare(str(b[1].position) ?? '')
    const ordered = entries
      .filter(([, t]) => parentOf(t) === null)
      .sort(byPosition)
      .flatMap((top) => [top, ...entries.filter(([, t]) => parentOf(t) === top[0]).sort(byPosition)])

    const tasks = ordered.map(([key, t]): PlannedTask => {
      const done = t.status === 'completed'
      const note = str(t.notes)?.slice(0, MAX_TEXT)
      const due = str(t.due)?.slice(0, 10)
      const doneAt = done ? (str(t.completed) ?? str(t.updated)) : undefined
      return {
        key,
        parentKey: parentOf(t),
        title: str(t.title)!.trim().slice(0, MAX_TEXT),
        ...(note && { note }),
        // Google stores the due date as midnight UTC: the date part is the calendar day in any time zone.
        ...(due && /^\d{4}-\d{2}-\d{2}$/.test(due) && { dueDate: due }),
        done,
        ...(doneAt && { doneAt }),
        starred: t.starred === true,
      }
    })
    report.lists++
    report.tasks += tasks.length
    return { name: str(list.title)?.trim() || 'Google Tasks', tasks }
  })
  return { lists, report }
}
