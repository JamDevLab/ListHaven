import { linkHost, webUrl } from '../tasks/link'

/** What another app sent through the share menu, to the Android app or the installed web app. */
export interface Shared {
  /** From the "+" of a widget: the list it shows, or the date of today. */
  listId?: string
  dueDate?: string
  subject?: string
  text?: string
}

const MAX_TITLE = 200

/** The share menu opens the installed web app at `/?title=…&text=…&url=…` (`share_target` in vite.config.ts). */
export function sharedToWeb(search: string): Shared | null {
  const { title, text = '', url = '' } = Object.fromEntries(new URLSearchParams(search)) as Record<string, string | undefined>
  if (!title && !text && !url) return null
  return { subject: title, text: text.includes(url) ? text : `${text}\n${url}` }
}

/** A new task from a share: the page title or the first words become the title, the first link the link, the rest the note. */
export function taskFromShare({ subject = '', text = '' }: Shared): { title: string; note: string; link?: string } {
  const whole = text.trim()
  // Without the punctuation that ends a sentence after the link.
  const link = /https?:\/\/\S+/i.exec(whole)?.[0].replace(/[.,;!?)\]]+$/, '')
  const url = webUrl(link)
  const found = url && { link }
  // A link in the middle of a text stays there too: the sentence would not make sense without it.
  const rest = link && whole.startsWith(link) ? whole.slice(link.length).trim() : link && whole.endsWith(link) ? whole.slice(0, -link.length).trim() : whole
  const name = subject.trim() || rest.split(/https?:\/\//i)[0].trim().split('\n')[0] || (url ? linkHost(url) : rest.split('\n')[0])
  const title = name.replace(/\s+/g, ' ').slice(0, MAX_TITLE)
  if (title.length < name.length) return { title, note: whole, ...found }
  // The title is not repeated at the start of the note.
  return { title, note: rest.startsWith(name) ? rest.slice(name.length).trim() : rest, ...found }
}
