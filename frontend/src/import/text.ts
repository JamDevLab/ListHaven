// Import of plain text, e.g. a watching order copied from a web page: one line is one entry.
import { MAX_TEXT, newTask, type PlannedTask } from './plan'

/** A number needs its dot or bracket: "12 Monkeys" and "2001: A Space Odyssey" are titles. */
const MARKER = /^(?:[-*•–]|\d{1,4}[.)])\s+/
const BOX = /^\[([ xX])\]\s+/

export function parseLines(text: string): PlannedTask[] {
  return text.split(/\r?\n/).flatMap((line, i) => {
    const entry = line.trim().replace(MARKER, '')
    const title = entry.replace(BOX, '').slice(0, MAX_TEXT)
    // A line with nothing but a marker or an empty box is no entry.
    if (!/[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(title)) return []
    return [{ ...newTask(i, title), done: /x/i.test(BOX.exec(entry)?.[1] ?? '') }]
  })
}
