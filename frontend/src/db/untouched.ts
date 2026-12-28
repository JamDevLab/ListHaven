import { t } from '../i18n/i18n'
import type { ListHavenDB } from './db'

/** Nothing of the user's own is on the device: no task ever, and at most the start list as the app created it. */
export async function untouched(db: ListHavenDB): Promise<boolean> {
  if ((await db.tasks.count()) > 0) return false
  const lists = await db.lists.filter((l) => !l.deleted).toArray()
  return lists.length === 0 || (lists.length === 1 && lists[0].listType === 'todo' && lists[0].name === t('seed.todo'))
}
