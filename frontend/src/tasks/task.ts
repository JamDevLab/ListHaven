// A task as the device stores it.
export interface Task {
  id: string
  listId: string
  /** Set for a subtask; only one level for now. */
  parentId: string | null
  title: string
  done: boolean
  doneAt?: string
  doneBy?: string
  /** Recurrence as an RRULE without DTSTART (see recurrence.ts); a tick moves the due date instead of finishing the task. */
  rrule?: string
  /** Last tick of a recurring task. */
  lastDoneAt?: string
  lastDoneBy?: string
  /** Who created the task and when; missing on tasks from older versions. */
  createdBy?: string
  createdAt?: string
  /** Fractional index; compare as plain strings. */
  position: string
  note?: string
  /** `YYYY-MM-DD` */
  dueDate?: string
  /** `HH:MM`, only together with `dueDate` */
  dueTime?: string
  /** Name of an icon in `icons.ts`, chosen by the user; otherwise derived from the title. */
  icon?: string
  /** Values of list type fields and extra fields, keyed by field key. */
  attrs: Record<string, unknown>
  deleted?: boolean
}
