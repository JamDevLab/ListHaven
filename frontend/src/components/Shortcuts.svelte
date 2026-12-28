<script lang="ts">
  // Global keyboard shortcuts (desktop) and their help dialog. The key mapping lives in shortcuts.ts.
  import { db, lists, route, tasks, typeOf, ui } from '../app/app.svelte'
  import { deleteTask, setDone, setDueToday } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { sidebarOrder } from '../lists/listStore'
  import { settings } from '../settings/settings.svelte'
  import Dialog from './Dialog.svelte'
  import { DONE_COLUMN } from '../listtypes/arrange'
  import { actionFor } from './shortcuts'

  let help = $state(false)

  const rows = () => [...document.querySelectorAll<HTMLElement>('[data-task-id]')]
  // A row that is gliding away is still in the page, but inert.
  const rowOf = (id: string) => rows().find((el) => el.dataset.taskId === id && !el.closest('[inert]'))
  const current = () => document.activeElement?.closest<HTMLElement>('[data-task-id]') ?? null
  const focusRow = (el: HTMLElement | undefined) => {
    el?.focus()
    el?.scrollIntoView({ block: 'nearest' })
  }
  // shortcut: fixed delay; moving a row in the DOM blurs it and the live query re-renders a moment later.
  const refocus = (id: string) => setTimeout(() => focusRow(rowOf(id)), 150)
  const neighbour = (el: HTMLElement) => {
    const all = rows()
    const i = all.indexOf(el)
    return all[i + 1] ?? all[i - 1]
  }
  const isTyping = (el: EventTarget | null) =>
    el instanceof HTMLElement && (el.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName))

  async function onkey(e: KeyboardEvent) {
    // Dialogs handle Esc themselves; everything else waits until they are closed.
    if (e.defaultPrevented || document.querySelector('dialog[open]:not([data-closing])')) return
    const action = actionFor({ key: e.key, altKey: e.altKey, ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey, altGraph: e.getModifierState('AltGraph'), targetIsTyping: isTyping(e.target) }, settings.singleKeys === 'on')
    if (!action) return
    const row = current()
    if (['toggleDone', 'toggleStar', 'delete', 'moveUp', 'moveDown', 'moveTo', 'dueToday'].includes(action) && !row) return
    // Only on a board; elsewhere Alt+← stays the browser's Back.
    const column = (action === 'columnLeft' || action === 'columnRight') && row?.closest<HTMLElement>('[data-drop-into]')
    if (action.startsWith('column') && !column) return
    // Must happen before the first await: keys that would otherwise scroll or click the focused button.
    e.preventDefault()
    const id = row?.dataset.taskId
    const task = id ? await db.tasks.get(id) : undefined
    const listId = task?.listId ?? route.current.listIds[0] ?? null
    // Viewers may navigate and star, nothing else.
    if (['newTask', 'toggleDone', 'delete', 'moveUp', 'moveDown', 'columnLeft', 'columnRight', 'moveTo', 'dueToday'].includes(action) && listId && !(await lists.canEdit(listId))) return

    if (action === 'newTask') ui.addFor = listId
    else if (action === 'next' || action === 'prev') {
      const all = rows()
      const i = row ? all.indexOf(row) : -1
      focusRow(all[row ? Math.min(Math.max(i + (action === 'next' ? 1 : -1), 0), all.length - 1) : 0])
    } else if (action === 'blur') row?.blur()
    else if (action === 'toggleDone' && task && row) {
      focusRow(neighbour(row)) // before the row leaves the open part
      await setDone(task.id, task.title, !task.done)
    } else if (action === 'toggleStar' && task) await tasks.setStar(task.id, !(await tasks.starredIds()).includes(task.id))
    else if (action === 'delete' && task && row) {
      const next = neighbour(row)
      if (await deleteTask(task.id)) focusRow(next)
    } else if (action === 'moveTo' && task) ui.move = { id: task.id, listId: task.listId }
    else if (action === 'dueToday' && task) {
      await setDueToday(task)
      refocus(task.id)
    } else if ((action === 'moveUp' || action === 'moveDown') && task) {
      if (route.current.page) return // sorted by date there, a move would not show
      const entry = (await lists.all()).find((l) => l.list.id === task.listId)
      if (entry?.member.viewSort !== 'own') return
      await tasks.move(task.id, action === 'moveUp' ? 'up' : 'down')
      refocus(task.id)
    } else if (column && task) {
      if (task.parentId !== null) return // subtasks stay with their task
      const all = [...column.parentElement!.querySelectorAll<HTMLElement>('[data-drop-into]')]
      const to = all[all.indexOf(column) + (action === 'columnRight' ? 1 : -1)]?.dataset.dropInto
      if (!to) return
      const entry = (await lists.all()).find((l) => l.list.id === task.listId)
      if (to === DONE_COLUMN) await setDone(task.id, task.title, true)
      else await tasks.moveToGroup(task.id, typeOf(entry?.list).groupBy!, to, entry?.member.viewSort === 'own' ? 'end' : 'keep')
      refocus(task.id)
    } else if (action === 'prevList' || action === 'nextList' || action.startsWith('list')) {
      const ids = sidebarOrder(await lists.all(), await lists.groups()).map((l) => l.list.id)
      if (!ids.length) return
      const n = Number(action.slice(4))
      if (n) return ids[n - 1] === undefined ? undefined : route.openList(ids[n - 1])
      const at = ids.indexOf(route.current.listIds[0])
      const to = action === 'nextList' ? at + 1 : at < 0 ? -1 : at - 1
      route.openList(ids[(to + ids.length) % ids.length])
    } else if (action === 'settings') route.go({ listIds: [], taskId: null, page: 'settings' })
    else if (action === 'today' || action === 'calendar' || action === 'search') route.openPage(action)
    else if (action === 'help') help = true
  }

  // The options page asks for the help with a window event.
  $effect(() => {
    const open = () => (help = true)
    window.addEventListener('listhaven:shortcuts', open)
    return () => window.removeEventListener('listhaven:shortcuts', open)
  })

  const groups = [
    { title: 'keys.general', items: [['?', 'keys.help'], [',', 'keys.settings'], ['t', 'keys.today'], ['c', 'keys.calendar'], ['/', 'keys.search'], [`${t('keys.ctrl')} + K`, 'keys.searchAnywhere'], [`${t('keys.ctrl')} + Z`, 'keys.undo'], [t('keys.esc'), 'keys.blur']] },
    {
      title: 'keys.tasks',
      items: [
        ['n', 'keys.new'], ['↓ / j', 'keys.next'], ['↑ / k', 'keys.prev'], [t('keys.enter'), 'keys.open'],
        [`x / ${t('keys.space')}`, 'keys.done'], ['s', 'keys.star'], ['d', 'keys.dueToday'], ['m', 'keys.moveTo'], [t('keys.del'), 'keys.delete'], ['Alt + ↑ / ↓', 'keys.move'], ['Alt + ← / →', 'keys.moveColumn'],
        ['Tab', 'keys.indent'], [`${t('keys.shift')} + Tab`, 'keys.outdent'],
      ],
    },
    { title: 'keys.lists', items: [['1 – 9', 'keys.openNth'], ['← / →', 'keys.prevNext']] },
  ]
</script>

<svelte:window onkeydown={onkey} />

{#if help}
  <Dialog title={t('keys.title')} onclose={() => (help = false)} float>
    {#each groups as g (g.title)}
      <h3>{t(g.title)}</h3>
      <dl>
        {#each g.items as [keys, label] (label)}
          <dt>{#each keys.split(' ') as part}{#if (part === '/' && keys !== '/') || part === '+' || part === '–'}{part}{:else}<kbd>{part}</kbd>{/if}{/each}</dt>
          <dd>{t(label)}</dd>
        {/each}
      </dl>
    {/each}
  </Dialog>
{/if}

<style>
  h3 {
    margin: 14px 0 6px;
    font: 600 12px var(--font-display);
    text-transform: uppercase;
    color: var(--muted);
  }
  dl {
    display: grid;
    grid-template-columns: 140px 1fr;
    gap: 6px 16px;
    margin: 0;
  }
  dt {
    display: flex;
    gap: 4px;
    align-items: center;
  }
  dd {
    margin: 0;
  }
  kbd {
    padding: 1px 6px;
    border: 1px solid var(--line);
    border-bottom-width: 2px;
    border-radius: 5px;
    font: 12px monospace;
  }
</style>
