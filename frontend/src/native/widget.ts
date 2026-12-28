// Data for the home screen widgets (android/…/Widgets.java). Android draws a widget itself and cannot read the app's
// database, so the app leaves a copy of what a widget may show, and picks up what was ticked there.
import { db, lists, quantityText, tasks, typeOf } from '../app/app.svelte'
import { dueOn, openDue } from '../app/due.svelte'
import { language } from '../i18n/i18n'
import { canEdit, listName, type ListEntry } from '../lists/listStore'
import { arrangeTasks } from '../listtypes/arrange'
import { resetEveryOf } from '../listtypes/reset'
import { localToday } from '../tasks/recurrence'
import type { Task } from '../tasks/task'

export interface WidgetRow {
  id: string
  title: string
  /** Quantity, or the list's name in the rows of Today. */
  info?: string
  due?: string
  time?: string
  done?: boolean
  /** The user may only read this list. */
  fixed?: boolean
}

export interface WidgetData {
  /** The day this was written; the widget asks for new data once a day. */
  day: string
  language: string
  /** Lists in the user's order, `open` = number of open tasks. */
  lists: { id: string; name: string; open: number; rows: WidgetRow[] }[]
  /** Open tasks due until a few days from now; the widget picks those due by today, also after midnight. */
  due: WidgetRow[]
}

/** The Java side of the widgets and the phone calendar, the same for the app (a plugin, async) and the pages without it (`ListHavenHost`, sync). */
export interface WidgetSide {
  showWidgets(data: string): unknown
  /** JSON array of `PhoneEvent`: replaces what stands in the phone calendar; ignored while that is turned off. */
  showInCalendar(events: string): unknown
  /** What was ticked or unticked in a widget and not taken over yet, by task id, as JSON of `Toggles`. */
  widgetToggles(): string | Promise<string>
  /** These are in the database now (JSON array of ids). */
  widgetToggled(ids: string): unknown
}
/** `due` is the date the widget showed: a repeating task that has moved on since is not ticked a second time. */
export type Toggles = Record<string, { done: boolean; due: string }>

const MAX_ROWS = 100 // nobody scrolls further in a widget, and the copy stays small

const row = (task: Task, info: string, entry?: ListEntry): WidgetRow => ({
  id: task.id,
  title: task.title,
  ...(info && { info }),
  ...(task.dueDate && { due: task.dueDate }),
  ...(task.dueDate && task.dueTime && { time: task.dueTime }),
  ...(task.done && { done: true }),
  ...(!canEdit(entry?.member) && { fixed: true }),
})

export async function widgetData(day = localToday()): Promise<WidgetData> {
  const entries = (await lists.all()).filter((e) => !e.member.archived)
  const byId = new Map(entries.map((e) => [e.list.id, e]))
  const { overdue, today, next } = await dueOn(day)
  return {
    day,
    language,
    lists: await Promise.all(
      entries.map(async (e) => {
        const { sections } = arrangeTasks(await tasks.tasksOf(e.list.id), typeOf(e.list), { sort: e.member.viewSort, categoryOrder: e.list.categoryOrder, grouped: e.list.grouped })
        const shown = sections.flatMap((s) => s.tasks.map((n) => n.task))
        return {
          id: e.list.id,
          name: listName(e),
          open: shown.filter((x) => !x.done).length,
          rows: shown.slice(0, MAX_ROWS).map((x) => row(x, quantityText(x.attrs), e)),
        }
      }),
    ),
    due: [...overdue, ...today, ...next].slice(0, MAX_ROWS).map((x) => row(x, listName(byId.get(x.listId)), byId.get(x.listId))),
  }
}

/** Ticks in the database what was ticked in a widget. The app and the background page may both try; one waits for the other. */
export async function applyToggles(side: WidgetSide): Promise<number> {
  return navigator.locks.request('listhaven.widget', async () => {
    const toggles = JSON.parse((await side.widgetToggles()) || '{}') as Toggles
    const ids = Object.keys(toggles)
    for (const id of ids) {
      const { done, due } = toggles[id]
      const task = await db.tasks.get(id)
      if (!task || task.deleted || task.done === done || (task.dueDate ?? '') !== due || !(await lists.canEdit(task.listId))) continue
      await tasks.setDone(id, done)
    }
    if (ids.length) await side.widgetToggled(JSON.stringify(ids))
    return ids.length
  })
}

/** Lists that uncheck themselves do so when they are opened; a widget shows them without that. */
export async function resetLists(): Promise<void> {
  for (const { list } of await lists.all()) await tasks.resetIfDue(list.id, resetEveryOf(list, typeOf(list)))
}

/** An open task for the phone calendar. Android repeats it by the rule itself. */
export interface PhoneEvent {
  id: string
  title: string
  list: string
  date: string
  time?: string
  rrule?: string
}

export async function phoneEvents(): Promise<PhoneEvent[]> {
  const names = new Map((await lists.all()).map((e) => [e.list.id, listName(e)]))
  return (await openDue()).map((x) => ({
    id: x.id,
    title: x.title,
    list: names.get(x.listId) ?? '',
    date: x.dueDate!,
    ...(x.dueTime && { time: x.dueTime }),
    ...(x.rrule && { rrule: x.rrule }),
  }))
}

/** Leaves fresh data for everything outside the app: the widgets and the phone calendar. */
export async function showOutside(side: WidgetSide): Promise<void> {
  await side.showWidgets(JSON.stringify(await widgetData()))
  await side.showInCalendar(JSON.stringify(await phoneEvents()))
}
