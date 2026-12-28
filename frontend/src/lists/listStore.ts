import { generateKeyBetween, generateNKeysBetween } from 'fractional-indexing'
import type { Tag } from './tags'
import { groupOf } from '../listtypes/arrange'
import { board } from '../listtypes/builtin'
import { categoriesOf, type Category } from '../listtypes/categories'
import { columnsOf, withColumns, type Column } from '../listtypes/columns'
import type { List, ListGroup, ListHavenDB, ListMember } from '../db/db'

export interface ListEntry {
  list: List
  /** This user's view of the list (order, list group, pinned, archived, view sort). */
  member: ListMember
}

/** Settings that a list can already get when it is created. */
export type ListChoices = Pick<List, 'icon' | 'addToTop' | 'deleteDoneAfterWeeks' | 'resetEvery' | 'photos' | 'grouped'>

/** How long "is shopping" stands in a list. */
export const SHOPPING_MS = 2 * 3600 * 1000

/** Viewers read only; a missing membership counts as editable (the server decides anyway). */
export const canEdit = (member?: ListMember): boolean => member?.role !== 'viewer'

/** The name this user sees: their own name for the list, else the list's name. */
export const listName = (entry?: ListEntry): string => entry?.member.name || entry?.list.name || ''

const bySortKey = <T extends { sortKey: string }>(a: T, b: T) => (a.sortKey < b.sortKey ? -1 : a.sortKey > b.sortKey ? 1 : 0)

/** The lists that are not archived, in the sidebar's order: those without a group, then group by group. */
export function sidebarOrder(entries: ListEntry[], groups: ListGroup[]): ListEntry[] {
  const open = entries.filter((e) => !e.member.archived)
  return [...open.filter((e) => !groups.some((g) => g.id === e.member.groupId)), ...groups.flatMap((g) => open.filter((e) => e.member.groupId === g.id))]
}

export function createListStore(db: ListHavenDB, { userId }: { userId: string }) {
  async function lastSortKey(): Promise<string | null> {
    const own = await db.listMembers.where('userId').equals(userId).toArray()
    return own.sort(bySortKey).at(-1)?.sortKey || null
  }

  async function updateMember(listId: string, changes: Partial<ListMember>): Promise<void> {
    const updated = await db.listMembers.update([listId, userId], changes)
    if (!updated) throw new Error(`User ${userId} is not a member of list ${listId}`)
  }

  async function join(listId: string, role: ListMember['role'], own: Partial<ListMember> = {}): Promise<void> {
    await db.listMembers.put({
      listId,
      userId,
      role,
      sortKey: generateKeyBetween(await lastSortKey(), null),
      groupId: null,
      pinned: false,
      archived: false,
      viewSort: 'own',
      ...own,
    })
  }

  /** This user's memberships of lists that are not deleted, in sidebar order, each with a sort key to move others next to. */
  async function liveOrder() {
    const own = (await db.listMembers.where('userId').equals(userId).toArray()).sort(bySortKey)
    const alive = new Set((await db.lists.bulkGet(own.map((m) => m.listId))).filter((l) => l && !l.deleted).map((l) => l!.id))
    const order = own.filter((m) => alive.has(m.listId))
    // A list joined by an invite has no sort key yet and shows on top; it gets one that keeps it there.
    const blank = order.filter((m) => !m.sortKey)
    const keys = generateNKeysBetween(null, order[blank.length]?.sortKey ?? null, blank.length)
    for (const [i, m] of blank.entries()) await updateMember(m.listId, { sortKey: (m.sortKey = keys[i]) })
    return order
  }

  return {
    /** Lists this user is a member of, in the user's own order; archived ones included (flag on `member`). */
    async all(): Promise<ListEntry[]> {
      const members = (await db.listMembers.where('userId').equals(userId).toArray()).sort(bySortKey)
      const byId = new Map((await db.lists.bulkGet(members.map((m) => m.listId))).flatMap((l) => (l ? [[l.id, l]] : [])))
      return members.flatMap((member) => {
        const list = byId.get(member.listId)
        return list && !list.deleted ? [{ list, member }] : []
      })
    },

    /** Whether this user may change the tasks of the list. */
    async canEdit(listId: string): Promise<boolean> {
      return canEdit(await db.listMembers.get([listId, userId]))
    },

    /** `own`: what only this user sees of the list. */
    async create(input: { name: string; listType: string } & Partial<ListChoices>, own: Pick<Partial<ListMember>, 'groupId' | 'pinned'> = {}): Promise<List> {
      const list: List = { id: crypto.randomUUID(), extraFields: [], addToTop: true, deleteDoneAfterWeeks: null, ...input }
      await db.transaction('rw', db.lists, db.listMembers, async () => {
        await db.lists.add(list)
        await join(list.id, 'owner', own)
      })
      return list
    },

    /** A copy of the list with all tasks open again. Reminders, stars and members stay with the original. */
    async duplicate(listId: string, name: string): Promise<List> {
      return db.transaction('rw', db.lists, db.listMembers, db.tasks, async () => {
        const from = await db.lists.get(listId)
        if (!from) throw new Error(`Unknown list ${listId}`)
        const { listType, extraFields, addToTop, deleteDoneAfterWeeks, categoryOrder, resetEvery, tags, columns, categories, icon, photos, grouped } = from
        const list: List = { id: crypto.randomUUID(), name, listType, extraFields, addToTop, deleteDoneAfterWeeks, ...(categoryOrder && { categoryOrder }), ...(resetEvery && { resetEvery }), ...(tags && { tags }), ...(columns && { columns }), ...(categories && { categories }), ...(icon && { icon }), ...(photos === false && { photos }), ...(grouped === false && { grouped }) }
        await db.lists.add(list)
        await join(list.id, 'owner')
        await updateMember(list.id, { groupId: (await db.listMembers.get([listId, userId]))?.groupId ?? null })
        const alive = (await db.tasks.where('listId').equals(listId).toArray()).filter((t) => !t.deleted)
        const newId = new Map(alive.map((t) => [t.id, crypto.randomUUID()]))
        await db.tasks.bulkAdd(
          alive.map(({ doneAt: _at, doneBy: _by, lastDoneAt: _lastAt, lastDoneBy: _lastBy, attrs: { assignee: _who, ...attrs }, ...t }) => ({
            ...t,
            attrs,
            id: newId.get(t.id)!,
            listId: list.id,
            parentId: newId.get(t.parentId ?? '') ?? null,
            done: false,
            createdBy: userId,
            createdAt: new Date().toISOString(),
          })),
        )
        return list
      })
    },

    /** Whether this user hears what the others add to the list. */
    setNotify: (listId: string, on: boolean) => updateMember(listId, { notify: on ? undefined : false }),

    /** Tells the other members; returns how to take it back. */
    async goShopping(listId: string): Promise<() => Promise<void>> {
      await db.lists.update(listId, { shoppingAt: Date.now(), shoppingBy: userId })
      return async () => void (await db.lists.update(listId, { shoppingAt: undefined, shoppingBy: undefined }))
    },

    /** Become a member of an existing list (through an invite link). */
    join,

    async rename(listId: string, name: string) {
      await db.lists.update(listId, { name })
    },

    /** Task values stay in `attrs`, so changing the type never loses data (ADR 0001). */
    async setType(listId: string, listType: string) {
      await db.lists.update(listId, { listType })
    },

    async remove(listId: string) {
      await db.lists.update(listId, { deleted: true })
    },

    /** Undo `remove`. */
    async restore(listId: string) {
      await db.lists.update(listId, { deleted: undefined })
    },

    /** Group order of a shopping list; empty goes back to the type's order. */
    setCategoryOrder: (listId: string, order: string[]) =>
      db.lists.update(listId, { categoryOrder: order.length ? order : undefined }).then(() => {}),
    /** `change` gets the stored tags: what the screen shows can be older than a change made just before. */
    changeTags: (listId: string, change: (tags: Tag[]) => Tag[]) =>
      db.transaction('rw', db.tables, async () => {
        const tags = change((await db.lists.get(listId))?.tags ?? [])
        await db.lists.update(listId, { tags: tags.length ? tags : undefined })
      }),
    changeCategories: (listId: string, change: (categories: Category[]) => Category[]) =>
      db.transaction('rw', db.tables, async () => {
        await db.lists.update(listId, { categories: change(categoriesOf((await db.lists.get(listId))?.categories)) })
      }),
    changeColumns: (listId: string, change: (columns: Column[]) => Column[]) =>
      db.transaction('rw', db.tables, async () => {
        const own = (await db.lists.get(listId))?.columns
        const [first] = columnsOf(own)
        const columns = change(columnsOf(own))
        // Tasks without a stored column show in the first one; write it down before another column becomes the first.
        if (columns[0].id !== first.id && columns.some((c) => c.id === first.id)) {
          const type = withColumns(board, own)
          const key = type.groupBy!
          const loose = await db.tasks.where('listId').equals(listId).filter((t) => t.parentId === null && t.attrs[key] !== first.id && groupOf(t, type) === first.id).toArray()
          await db.tasks.bulkUpdate(loose.map((t) => ({ key: t.id, changes: { attrs: { ...t.attrs, [key]: first.id } } })))
        }
        await db.lists.update(listId, { columns })
      }),
    /** `undefined` goes back to the icon of the list type. */
    setIcon: (listId: string, icon?: string) => db.lists.update(listId, { icon }).then(() => {}),
    setChoices: (listId: string, change: Partial<ListChoices>) => db.lists.update(listId, change).then(() => {}),

    /** Move a list one place up or down in this user's order. Returns false at the edge. */
    async move(listId: string, direction: 'up' | 'down'): Promise<boolean> {
      const order = await liveOrder()
      const i = order.findIndex((m) => m.listId === listId)
      const j = direction === 'up' ? i - 1 : i + 1
      if (i < 0 || j < 0 || j >= order.length) return false
      // Between the neighbour and the one beyond it.
      const [lo, hi] = direction === 'up' ? [order[j - 1], order[j]] : [order[j], order[j + 1]]
      await updateMember(listId, { sortKey: generateKeyBetween(lo?.sortKey ?? null, hi?.sortKey ?? null) })
      return true
    },

    /** Drag & drop: put a list right before or after another one, in that list's group. */
    async moveTo(listId: string, targetId: string, place: 'before' | 'after'): Promise<void> {
      if (listId === targetId) return
      const order = (await liveOrder()).filter((m) => m.listId !== listId)
      const j = order.findIndex((m) => m.listId === targetId)
      if (j < 0) return
      const [lo, hi] = place === 'before' ? [order[j - 1], order[j]] : [order[j], order[j + 1]]
      await updateMember(listId, { sortKey: generateKeyBetween(lo?.sortKey ?? null, hi?.sortKey ?? null), groupId: order[j].groupId })
    },

    setGroup: (listId: string, groupId: string | null) => updateMember(listId, { groupId }),
    setPinned: (listId: string, pinned: boolean) => updateMember(listId, { pinned }),
    archive: (listId: string, archived: boolean) => updateMember(listId, { archived }),
    setViewSort: (listId: string, viewSort: ListMember['viewSort']) => updateMember(listId, { viewSort }),
    /** Own name for a list someone else owns; empty goes back to the list's name. */
    setOwnName: (listId: string, name: string) => updateMember(listId, { name: name || undefined }),

    async createGroup(name: string): Promise<ListGroup> {
      const own = (await db.listGroups.where('userId').equals(userId).toArray()).sort(bySortKey)
      const group: ListGroup = {
        id: crypto.randomUUID(),
        userId,
        name,
        sortKey: generateKeyBetween(own.at(-1)?.sortKey || null, null),
        collapsed: false,
      }
      await db.listGroups.add(group)
      return group
    },

    renameGroup: (groupId: string, name: string) => db.listGroups.update(groupId, { name }).then(() => {}),
    setGroupCollapsed: (groupId: string, collapsed: boolean) => db.listGroups.update(groupId, { collapsed }).then(() => {}),

    /** Delete a list group; its lists stay and become ungrouped. */
    async removeGroup(groupId: string): Promise<void> {
      await db.transaction('rw', db.listGroups, db.listMembers, async () => {
        await db.listGroups.update(groupId, { deleted: true })
        const members = (await db.listMembers.where('userId').equals(userId).toArray()).filter((m) => m.groupId === groupId)
        await Promise.all(members.map((m) => db.listMembers.update([m.listId, userId], { groupId: null })))
      })
    },

    async groups(): Promise<ListGroup[]> {
      return (await db.listGroups.where('userId').equals(userId).toArray()).filter((g) => !g.deleted).sort(bySortKey)
    },
  }
}

export type ListStore = ReturnType<typeof createListStore>
