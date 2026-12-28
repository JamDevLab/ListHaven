// The members of shared lists, as last given by the server (account.members keeps them on the device).
import type { Member } from '../account/api'
import { db } from '../app/app.svelte'
import { live } from '../app/live.svelte'
import { LOCAL_USER } from '../db/db'
import { TAG_COLORS } from './tags'

/** List id → members; this user's own id is `local`, as in the tasks. An older server knows no colours, so the place gives one. */
export async function membersIn(ids: string[]): Promise<Map<string, Member[]>> {
  const me = (await db.syncMeta.get('accountId'))?.value
  const rows = await db.syncMeta.bulkGet(ids.map((id) => `members:${id}`))
  return new Map(ids.map((id, i) => [id, ((rows[i]?.value ?? []) as Member[]).map((m, place) => ({ avatar: { color: TAG_COLORS[place % TAG_COLORS.length] }, ...m, ...(m.userId === me && { userId: LOCAL_USER }) }))]))
}

export const membersOf = (listIds: () => string[]) => live(listIds, membersIn, new Map<string, Member[]>())

export const memberIn = (members: Member[] | undefined, userId?: string) => (userId ? members?.find((m) => m.userId === userId) : undefined)
export const nameIn = (members: Member[] | undefined, userId?: string) => memberIn(members, userId)?.displayName
