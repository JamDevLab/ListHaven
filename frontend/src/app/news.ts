// Android app only: tells what other members did in a shared list while the app was not on the screen. The server does the
// same for browsers (backend/listhaven/sharing/news.py).
import { account } from '../account/account.svelte'
import { LOCAL_USER } from '../db/db'
import { t } from '../i18n/i18n'
import { listName, SHOPPING_MS } from '../lists/listStore'
import { nameIn } from '../lists/memberNames.svelte'
import type { Pulled } from '../sync/apply'
import { assigneeOf, notificationId } from '../tasks/reminders'
import type { Task } from '../tasks/task'
import { db, lists } from './app.svelte'
import { native } from './notifications'

/** Read by News.java. */
export interface Message {
  id: number
  listId: string
  title: string
  body: string
}

const SHOWN = 5
const titles = (tasks: Task[]) => tasks.slice(0, SHOWN).map((x) => x.title).join(', ') + (tasks.length > SHOWN ? ` (+${tasks.length - SHOWN})` : '')

/** `known`: the lists this device had before; a list joined just now brings no news. */
export async function messages({ before, added, shopping }: Pulled, known: Set<string>, now = Date.now()): Promise<Message[]> {
  const out: Message[] = []
  const found = (await db.tasks.bulkGet([...new Set([...added, ...before.keys()])])).filter((x) => !!x && !x.done && !x.deleted && !x.parentId) as Task[]
  for (const entry of await lists.all()) {
    const { list, member } = entry
    if (!known.has(list.id) || (list.memberCount ?? 1) < 2 || member.archived || member.notify === false) continue
    const tasks = found.filter((x) => x.listId === list.id)
    const mine = tasks.filter((x) => assigneeOf(x) === LOCAL_USER && (added.has(x.id) ? x.createdBy !== LOCAL_USER : assigneeOf(before.get(x.id)!) !== LOCAL_USER))
    const fresh = tasks.filter((x) => added.has(x.id) && x.createdBy !== LOCAL_USER && !mine.includes(x))
    const goes = shopping.has(list.id) && list.shoppingBy !== LOCAL_USER && now - (list.shoppingAt ?? 0) < SHOPPING_MS
    if (!mine.length && !fresh.length && !goes) continue
    const members = (await account.members(list.id)) ?? undefined
    const tell = (kind: string, body: string) => out.push({ id: notificationId(`${list.id}|${kind}|${now}`), listId: list.id, title: listName(entry), body })
    if (goes) tell('shopping', t('notify.shopping', { name: nameIn(members, list.shoppingBy) ?? t('notify.someone') }))
    if (mine.length) tell('assigned', t('notify.assigned', { titles: titles(mine) }))
    for (const who of new Set(fresh.map((x) => x.createdBy))) {
      const theirs = titles(fresh.filter((x) => x.createdBy === who))
      const name = nameIn(members, who)
      tell(`added|${who}`, name ? t('notify.added', { name, titles: theirs }) : t('notify.new', { titles: theirs }))
    }
  }
  return out
}

export async function tellNews(pulled: Pulled, known: Set<string>): Promise<void> {
  const list = await messages(pulled, known)
  if (!list.length) return
  const json = JSON.stringify(list)
  if (window.ListHavenHost) window.ListHavenHost.news?.(json)
  else await native.news({ messages: json })
}
