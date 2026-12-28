import Dexie from 'dexie'
import { groupByDue, NEXT_DAYS, type DueGroups } from '../tasks/overview'
import { addDays, localToday } from '../tasks/recurrence'
import { LOCAL_USER } from '../db/db'
import { membersIn, nameIn } from '../lists/memberNames.svelte'
import { assigneeOf } from '../tasks/reminders'
import type { Task } from '../tasks/task'
import { db, lists } from './app.svelte'
import { live } from './live.svelte'

/** Tasks with a due date up to `end`, in all lists that are not archived. */
export async function openDue(end?: string): Promise<Task[]> {
  const found = await db.tasks.where('dueDate').between(Dexie.minKey, end ?? Dexie.maxKey, true, true).filter((t) => !t.done && !t.deleted).toArray()
  const shown = new Set((await lists.all()).filter((e) => !e.member.archived).map((e) => e.list.id))
  const parents = new Map((await db.tasks.bulkGet(found.flatMap((t) => t.parentId ?? []))).flatMap((p) => (p ? [[p.id, p] as const] : [])))
  // A subtask of a ticked task is out of sight in its list, so it is not due here either.
  return found.filter((t) => shown.has(t.listId) && !parents.get(t.parentId ?? '')?.done)
}

/** What is due on `day` and shortly after, without what another member does. */
export async function dueOn(day: string): Promise<DueGroups> {
  const found = await openDue(addDays(day, NEXT_DAYS))
  const members = await membersIn([...new Set(found.map((t) => t.listId))])
  // Whoever left the list does not do it any more, so it is everyone's again.
  const others = (t: Task) => assigneeOf(t) !== LOCAL_USER && !!nameIn(members.get(t.listId), assigneeOf(t))
  return groupByDue(found.filter((t) => !others(t)), day)
}

/** Today's date. Call it during component setup. */
export function currentDay(): { readonly current: string } {
  // An app left open overnight shows the new day when it comes back to the front, or within a minute.
  let today = $state(localToday())
  $effect(() => {
    const check = () => (today = localToday())
    const timer = setInterval(check, 60_000)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  })
  return {
    get current() {
      return today
    },
  }
}

/** What is due in all lists that are not archived; `null` until loaded. Call it during component setup. */
export function dueTasks(): { readonly current: DueGroups | null } {
  const today = currentDay()
  return live(() => today.current, dueOn, null as DueGroups | null)
}
