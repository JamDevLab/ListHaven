// Import of CSV files: a project exported from Todoist, or any table with a title column.
import type { FieldDef } from '../listtypes/listTypes'
import { parseDue } from '../tasks/parseDue'
import { webUrl } from '../tasks/link'
import { MAX_TEXT, newTask, type ImportPlan, type PlannedTask } from './plan'

/** Accepted headings, in lower case. */
const HEADINGS = {
  title: ['title', 'titel', 'task', 'aufgabe', 'name', 'content', 'summary'],
  list: ['list', 'liste', 'project', 'projekt'],
  note: ['note', 'notes', 'notiz', 'notizen', 'description', 'beschreibung'],
  due: ['due', 'due date', 'date', 'datum', 'fällig', 'fällig am', 'fälligkeit'],
  time: ['time', 'due time', 'uhrzeit', 'zeit'],
  done: ['done', 'completed', 'status', 'erledigt'],
  tags: ['tags', 'labels', 'tag', 'label'],
  link: ['link', 'url', 'website', 'adresse'],
  kind: ['kind', 'art', 'typ', 'type', 'title type'],
}
type Column = keyof typeof HEADINGS
const DONE = /^(true|1|x|yes|ja|done|completed|erledigt)$/i
const MAX_TAG = 50

/** UTF-8, or what older Excel versions write. */
export function decodeCsv(bytes: Uint8Array): string {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return new TextDecoder('windows-1252').decode(bytes)
  }
}

/** Rows of cells; a quoted cell may hold the separator, line breaks and doubled quotes. */
function readRows(text: string): string[][] {
  text = text.replace(/^\uFEFF/, '')
  const heading = text.split(/\r?\n/, 1)[0]
  const separator = [',', ';', '\t'].sort((a, b) => heading.split(b).length - heading.split(a).length)[0]
  const rows: string[][] = [[]]
  let cell = ''
  let quoted = false
  const endCell = () => {
    rows.at(-1)!.push(cell.trim())
    cell = ''
  }
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c !== '"') cell += c
      else if (text[i + 1] === '"') cell += text[++i]
      else quoted = false
    } else if (c === '"' && !cell.trim()) {
      quoted = true
      cell = ''
    } else if (c === separator) endCell()
    else if (c === '\n') {
      endCell()
      rows.push([])
    } else if (c !== '\r') cell += c
  }
  endCell()
  return rows.filter((r) => r.some(Boolean))
}

const oneLine = (text: string) => text.replace(/\s+/g, ' ')

/** Whether pasted text is a table: its first line has several columns, one of them the title. */
export function isCsv(text: string): boolean {
  const heading = readRows(text.trimStart().split(/\r?\n/, 1)[0])[0] ?? []
  return heading.length > 1 && heading.some((h) => HEADINGS.title.includes(h.toLowerCase()))
}

/** Only when the whole text is a date: of "every 3 days" nothing may get lost. */
function readDate(text: string, now: Date): Pick<PlannedTask, 'dueDate' | 'dueTime'> | null {
  const due = parseDue(`x ${text.replace(/^(\d{4}-\d\d-\d\d)T(\d\d:\d\d).*$/, '$1 $2')}`, now)
  return due?.title === 'x' ? { dueDate: due.date, ...(due.time && { dueTime: due.time }) } : null
}

const addNote = (task: PlannedTask, ...texts: string[]) => {
  const note = [task.note, ...texts].filter(Boolean).join('\n\n').slice(0, MAX_TEXT)
  if (note) task.note = note
}
const setTags = (task: PlannedTask, names: string[]) => {
  const tags = [...new Set(names.map((n) => n.trim().slice(0, MAX_TAG)).filter(Boolean))]
  if (tags.length) task.tags = tags
}

/** The option a word of the cell names, in any language: "TV Series" is `series`. */
function optionNamed(text: string, field: FieldDef): string | undefined {
  const words = text.toLowerCase().split(/[^\p{L}]+/u).map((w) => (w === 'movie' ? 'film' : w))
  return field.options?.find((o) => [o, ...Object.values(field.optionLabels?.[o] ?? {})].some((name) => words.includes(name!.toLowerCase())))
}

/** `fileName` names the list when no column does; `kind` is the field for a column with the kind of entry. Throws when there is no title column. */
export function parseCsvTasks(text: string, fileName: string, now = new Date(), kind?: FieldDef): ImportPlan {
  const [heading = [], ...rows] = readRows(text)
  const names = heading.map((h) => h.toLowerCase())
  // Todoist appends the project's id: "Home [2203306141].csv".
  const fallback = fileName.replace(/\.[^.]*$/, '').replace(/\s*\[\w+\]$/, '').trim() || 'CSV'
  const report: ImportPlan['report'] = { lists: 0, tasks: 0, skipped: 0, unmapped: {} }
  const lists = names.includes('type') && names.includes('content') ? [{ name: fallback, tasks: todoist(names, rows, now) }] : table(names, rows, fallback, now, report, kind)
  report.lists = lists.length
  report.tasks = lists.reduce((n, l) => n + l.tasks.length, 0)
  return { lists, report }
}

/** Format: https://www.todoist.com/help/articles/import-or-export-a-project-as-a-csv-file-in-todoist-YC8YvN */
function todoist(names: string[], rows: string[][], now: Date): PlannedTask[] {
  const tasks: PlannedTask[] = []
  let section = ''
  let top: string | null = null
  rows.forEach((row, i) => {
    const cell = (name: string) => row[names.indexOf(name)] ?? ''
    const type = cell('type').toLowerCase()
    const content = type === 'note' ? cell('content') : oneLine(cell('content'))
    if (type === 'section') section = content
    if (type === 'note' && tasks.length) addNote(tasks.at(-1)!, content)
    if (type !== 'task' || !content) return
    const labels: string[] = []
    const title = content.replace(/(^|\s)@([\p{L}\p{N}_-]+)(?=\s|$)/gu, (_all, _space, label: string) => (labels.push(label), '')).trim()
    const task = newTask(i, title || content)
    setTags(task, [section, ...labels])
    if (+cell('indent') > 1) task.parentKey = top
    else top = task.key
    task.starred = cell('priority') === '1' // the highest
    addNote(task, cell('description'))
    const date = cell('date')
    const deadline = cell('deadline')
    const due = readDate(date || deadline, now)
    if (due) Object.assign(task, due)
    else addNote(task, date)
    if (deadline && (date || !due)) addNote(task, `Deadline: ${deadline}`)
    tasks.push(task)
  })
  return tasks
}

function table(names: string[], rows: string[][], fallback: string, now: Date, report: ImportPlan['report'], kindField?: FieldDef): ImportPlan['lists'] {
  const at = Object.fromEntries(Object.entries(HEADINGS).map(([column, known]) => [column, names.findIndex((n) => known.includes(n))])) as Record<Column, number>
  if (at.title < 0) throw new Error('No title column')
  const lists = new Map<string, PlannedTask[]>()
  rows.forEach((row, i) => {
    const cell = (column: Column) => row[at[column]] ?? ''
    if (!cell('title')) return void report.skipped++
    const task = newTask(i, oneLine(cell('title')))
    task.done = DONE.test(cell('done'))
    addNote(task, cell('note'))
    const link = webUrl(cell('link'))
    const kind = kindField && optionNamed(cell('kind'), kindField)
    if (link || kind) task.attrs = { ...(kind && { kind }), ...(link && { link }) }
    if (!link) addNote(task, cell('link'))
    setTags(task, cell('tags').split(/[,;]/))
    const date = `${cell('due')} ${cell('due') && cell('time')}`.trim()
    const due = readDate(date, now)
    if (due) Object.assign(task, due)
    else addNote(task, date)
    const list = cell('list') || fallback
    lists.get(list)?.push(task) ?? lists.set(list, [task])
  })
  return [...lists].map(([name, tasks]) => ({ name: name.slice(0, MAX_TEXT), tasks }))
}
