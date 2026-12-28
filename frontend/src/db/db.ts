import Dexie, { type EntityTable } from 'dexie'
import type { Task } from '../tasks/task'
import type { Category } from '../listtypes/categories'
import type { Column } from '../listtypes/columns'
import type { FieldDef } from '../listtypes/listTypes'
import type { Tag } from '../lists/tags'
import type { Suggestion } from '../listtypes/suggestions'
import type { StoredPhoto } from '../photos/photoStore'
import { LOCAL_USER } from '../sync/fields'
import { installOutbox, type MetaRow, type Outbox, type OutboxEntry } from '../sync/outbox'

// Local database on the device (IndexedDB via Dexie).

/** The device acts as this one local user; sync translates it to the account id (defined in sync/fields.ts). */
export { LOCAL_USER }

export interface List {
  id: string
  name: string
  /** Id of a list type definition (`todo`, `shopping`, …). */
  listType: string
  extraFields: FieldDef[]
  addToTop: boolean
  /** `null` = never delete done tasks automatically. */
  deleteDoneAfterWeeks: number | null
  deleted?: boolean
  /** Written by the server: how many members the list has (more than 1 = shared). */
  memberCount?: number
  /** Shopping: category values in the order the user walks through the store; others follow in the type's order. */
  categoryOrder?: string[]
  /** Name in ICONS; unset = the list type's. */
  icon?: string
  /** Shopping: own categories; unset = the list type's. */
  categories?: Category[]
  tags?: Tag[]
  /** Board: own columns, the done column last; unset = the list type's. */
  columns?: Column[]
  /** Module "reset": when the list was last reset (ms) and the list's own period; unset = the list type's. */
  lastResetAt?: number
  resetEvery?: 'daily' | 'weekly' | 'off'
  /** `false`: no photos on its tasks. */
  photos?: boolean
  /** `false`: one order of its own instead of groups (not on a board). */
  grouped?: boolean
  /** Shopping: who said when (ms) that they are going shopping. */
  shoppingAt?: number
  shoppingBy?: string
}

/** Per-user view of a list: order, list group, pinned, archived, view sort. */
export interface ListMember {
  listId: string
  userId: string
  role: 'owner' | 'editor' | 'viewer'
  sortKey: string
  groupId: string | null
  pinned: boolean
  archived: boolean
  viewSort: 'own' | 'due' | 'title'
  /** This user's own name for the list; only the owner renames the list itself. */
  name?: string
  /** `false`: no messages about what the others add. */
  notify?: boolean
}

export interface ListGroup {
  id: string
  userId: string
  name: string
  sortKey: string
  collapsed: boolean
  deleted?: boolean
}

/** Per-user options; one row, `id` = `local` on the device. A missing field means the default. */
export interface UserSettings {
  id: string
  quantityFromTitle?: boolean
  /** https topic URL the server posts reminders to; missing = off. */
  ntfyUrl?: string
  /** Address the Webhook add-on posts the account's changes to (https). */
  webhookUrl?: string
  /** Address the server posts due reminders to as JSON (https); missing = off. */
  reminderWebhookUrl?: string
}

export interface TaskStar {
  taskId: string
  userId: string
  starredAt: string
  deleted?: boolean
}

/** One user's reminder for a task; `remindAt` is UTC ms, missing = off. */
export interface Reminder {
  taskId: string
  userId: string
  remindAt?: number
  deleted?: boolean
}

export class ListHavenDB extends Dexie {
  lists!: EntityTable<List, 'id'>
  listMembers!: Dexie.Table<ListMember, [string, string]>
  listGroups!: EntityTable<ListGroup, 'id'>
  userSettings!: EntityTable<UserSettings, 'id'>
  tasks!: EntityTable<Task, 'id'>
  taskStars!: Dexie.Table<TaskStar, [string, string]>
  reminders!: Dexie.Table<Reminder, [string, string]>
  suggestions!: EntityTable<Suggestion, 'id'>
  /** Large photos, only on this device; tasks sync their id and a preview (`attrs.photo`). */
  photos!: EntityTable<StoredPhoto, 'id'>
  outbox!: Dexie.Table<OutboxEntry, number>
  syncMeta!: Dexie.Table<MetaRow, string>

  /** Records local writes for sync; off until an account is signed in. */
  readonly recorder: Outbox

  constructor(name = 'listhaven', now: () => number = Date.now) {
    super(name)
    this.recorder = installOutbox(this, now)
    // shortcut: `done` is a boolean and IndexedDB cannot index booleans, so a list is loaded by listId
    // and filtered in memory; add a numeric done index if the 10,000-task browser test shows a need.
    this.version(1).stores({
      lists: 'id',
      listMembers: '[listId+userId], userId',
      listGroups: 'id, userId',
      tasks: 'id, listId, parentId',
      taskStars: '[taskId+userId], userId',
    })
    // Sync: local changes waiting for the server (indexed per field for the apply step) and key/value metadata.
    this.version(2).stores({ outbox: '++seq, [entity+id+field]', syncMeta: 'key' })
    this.version(3).stores({ userSettings: 'id' })
    this.version(4).stores({ reminders: '[taskId+userId], userId' })
    this.version(5).stores({ suggestions: 'id, listId' })
    // Today looks up tasks by due date.
    this.version(6).stores({ tasks: 'id, listId, parentId, dueDate' })
    // Older versions skipped `lists.tags` (7), `lists.columns` (8) `lists.icon` and `lists.categories` (9), `userSettings.reminderWebhookUrl` (10), `listMembers.notify` and `lists.shoppingAt` (11) while pulling and moved on; pull everything once more. A new synced field needs this again.
    for (const v of [7, 8, 9, 10, 11]) this.version(v).upgrade((tx) => tx.table('syncMeta').delete('cursor'))
    this.version(12).stores({ photos: 'id' })
  }
}
