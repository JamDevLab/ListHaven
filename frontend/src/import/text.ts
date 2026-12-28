// Import of plain text, e.g. a watching order copied from a web page: one line is one entry. Text of a CSV file is read as its table.
import type { FieldDef } from '../listtypes/listTypes'
import { parseLeadingQuantity } from '../listtypes/quantity'
import { normalize } from '../listtypes/suggestions'
import { webUrl } from '../tasks/link'
import { isCsv, parseCsvTasks } from './csv'
import { MAX_TEXT, newTask, type PlannedTask } from './plan'

export interface Line extends PlannedTask {
  /** A line without a bullet between lines that have one, or a Markdown heading: most likely no entry. */
  heading: boolean
}

/** Text and what was ticked or unticked by hand, by title. */
export interface Pasted {
  text: string
  choice: Record<string, boolean>
}

/** A number needs its dot or bracket: "12 Monkeys" and "2001: A Space Odyssey" are titles. */
const MARKER = /^(?:[-*•–]|\d{1,4}[.)])\s+/
const BOX = /^\[([ xX])\]\s+/
const HEADING = /^#{1,6}\s+/
/** Markdown; an address may hold one pair of brackets, as those of Wikipedia do. */
const LINK = /\[([^[\]]+)\]\((https?:\/\/(?:[^\s()]|\([^\s()]*\))+)\)/gi
const LAST_URL = /\s+(https?:\/\/\S+)$/i
const QUOTED = /^[„“"»«]([^„“”"»«]+)[“”"«»]/

/** `units` (of a list with quantities) also reads "1/2 kg Mehl" as an amount. */
export function parseLines(text: string, units?: readonly string[]): Line[] {
  const lines = text.split(/\r?\n/).flatMap((raw, i) => {
    const line = raw.trim().slice(0, MAX_TEXT)
    const entry = line.replace(HEADING, '').replace(MARKER, '')
    let link: string | undefined
    let title = entry.replace(BOX, '').replace(LINK, (_, name: string, url: string) => ((link ??= url), name))
    if (!link) title = title.replace(LAST_URL, (_, url: string) => ((link = url), ''))
    title = title.trim().replace(QUOTED, '$1')
    // A line with nothing but a marker or an empty box is no entry.
    if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)) return []
    const { title: name, ...amount } = units ? parseLeadingQuantity(title, units) : { title }
    const attrs = { ...amount, ...(webUrl(link) && { link }) }
    const marked = MARKER.test(line) || BOX.test(line)
    return [{ ...newTask(i, name), done: /x/i.test(BOX.exec(entry)?.[1] ?? ''), ...(Object.keys(attrs).length && { attrs }), marked, heading: HEADING.test(line) }]
  })
  const list = lines.filter((x) => x.marked).length > lines.length / 2
  return lines.map(({ marked, ...line }) => ({ ...line, heading: line.heading || (list && !marked) }))
}

/** The entries of a pasted text or of a CSV file. All lists of a file go into one; their names become tags then, as sections do. */
export function parseEntries(text: string, units?: readonly string[], kind?: FieldDef): Line[] {
  if (!isCsv(text)) return parseLines(text, units)
  const { lists } = parseCsvTasks(text.trimStart(), '', new Date(), kind)
  return lists.flatMap(({ name, tasks }) =>
    tasks.map((task) => {
      const { title, ...amount } = units ? parseLeadingQuantity(task.title, units) : task
      const tags = lists.length > 1 ? [name, ...(task.tags ?? [])] : task.tags
      return { ...task, title, ...(tags && { tags }), ...(units && { attrs: { ...amount, ...task.attrs } }), heading: false }
    }),
  )
}

/** Whether a line is taken over; `open` holds the normalized names that are on the list already. */
export const isTaken = (line: Line, choice: Pasted['choice'], open?: ReadonlySet<string>): boolean =>
  choice[line.title] ?? !(line.heading || open?.has(normalize(line.title)))

/**
 * The text of a paste. Copied from a web page its plain text has neither bullets nor link addresses,
 * so a list in the HTML that came with it is written as Markdown.
 */
export function clipboardText(data: DataTransfer | null): string {
  const plain = data?.getData('text/plain') ?? ''
  const html = data?.getData('text/html')
  if (!html) return plain
  // A parsed document runs no scripts and loads nothing.
  const doc = new DOMParser().parseFromString(html, 'text/html')
  if (!doc.querySelector('li')) return plain
  for (const el of doc.querySelectorAll('script, style')) el.remove()
  const texts = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT)
  while (texts.nextNode()) texts.currentNode.nodeValue = texts.currentNode.nodeValue!.replace(/\s+/g, ' ')
  for (const a of doc.querySelectorAll<HTMLAnchorElement>('a[href^="http" i]')) {
    const name = a.textContent.replace(/[[\]]/g, '').trim()
    if (name) a.replaceWith(`[${name}](${a.href.replaceAll('(', '%28').replaceAll(')', '%29')})`)
  }
  for (const el of doc.querySelectorAll('li, h1, h2, h3, h4, h5, h6')) el.prepend(el.tagName === 'LI' ? '\n* ' : '\n# ')
  for (const el of doc.querySelectorAll('li, h1, h2, h3, h4, h5, h6, p, div, tr, br')) el.after('\n')
  return doc.body.textContent
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join('\n')
}
