<script lang="ts">
  // The menu behind the three dots of a task row. It lives in App and not in the row: a row can be dragged, clips and moves away.
  import { IconArrowUp, IconCalendar, IconIndent, IconOutdent, IconSubtask, IconTrash } from '../icons/ui'
  import IconCheck from '../icons/IconCheck.svelte'
  import { lists, route, tasks, ui, type RowMenuFor } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { needReminders } from '../app/needReminders'
  import { deleteTask, moveTasks } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { canEdit, listName, type ListEntry } from '../lists/listStore'
  import DueDialog, { type When } from './DueDialog.svelte'
  import { menuPop } from './motion'

  let { task, button, sorted, indent, outdent }: RowMenuFor = $props()

  const entries = live(() => 0, () => lists.all(), null as ListEntry[] | null)
  const targets = $derived(entries.current?.filter((e) => e.list.id === task.listId || (!e.member.archived && canEdit(e.member))) ?? [])
  let menu = $state<HTMLElement>()
  let dating = $state(false)

  function close() {
    ui.rowMenu = null
    dating = false // Svelte takes this component back when the next menu opens while the date window still fades out
  }
  /** Focus goes back first, so that a dialog opened by the action returns it there too. Closing takes the props away, so it is last. */
  const pick = (action: () => unknown) => () => {
    button.focus()
    void action()
    close()
  }

  function setDue(to: When) {
    void tasks.update(task.id, { dueDate: to.date || undefined, dueTime: to.time || undefined, rrule: to.rrule })
    close()
    if (to.date) void needReminders()
  }
  function addSubtask() {
    ui.subtaskOf = task.id
    route.openTask(task.id)
  }

  /** Below the button, or as far up as it takes to fit on the screen. Again when the lists have loaded. */
  function place(el: HTMLElement) {
    const at = button.getBoundingClientRect()
    const fit = () => {
      el.style.right = `${document.documentElement.clientWidth - at.right}px`
      el.style.top = `${Math.max(8, Math.min(at.bottom + 4, innerHeight - el.offsetHeight - 8))}px`
    }
    const size = new ResizeObserver(fit)
    size.observe(el)
    fit()
    el.focus()
    return () => size.disconnect()
  }

  function onkey(e: KeyboardEvent) {
    e.stopPropagation() // the shortcuts of the page wait
    if (e.key === 'Escape' || e.key === 'Tab') {
      e.preventDefault()
      pick(() => {})()
    }
    // Not a held key: it would go on deleting whatever is focused next.
    if (e.key === 'Delete' && !e.repeat) {
      e.preventDefault()
      pick(() => deleteTask(task.id))()
      return
    }
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const all = [...menu!.querySelectorAll('button')]
    const i = all.indexOf(document.activeElement as HTMLButtonElement)
    all[i < 0 ? (step > 0 ? 0 : all.length - 1) : (i + step + all.length) % all.length].focus()
  }
  const outside = (e: Event) => {
    const el = e.target as Node
    if (!dating && !menu?.contains(el) && !button.contains(el)) close()
  }
</script>

<svelte:window onpointerdowncapture={outside} onscrollcapture={outside} onresize={() => dating || close()} />

{#if dating}
  <DueDialog when={{ date: task.dueDate ?? '', time: task.dueTime ?? '', rrule: task.rrule }} title={t('field.dueDate')} onpick={setDue} onclose={close} />
{:else}
  <div class="menu" role="menu" tabindex="-1" aria-label={t('task.menu')} bind:this={menu} {@attach place} onkeydown={onkey} transition:menuPop|global>
    {#if sorted}<button role="menuitem" onclick={pick(() => tasks.moveToTop(task.id))}><IconArrowUp size={18} />{t('task.toTop')}</button>{/if}
    <button role="menuitem" onclick={() => (button.focus(), (dating = true))}><IconCalendar size={18} />{t(task.dueDate ? 'date.title' : 'date.add')}</button>
    {#if task.parentId === null}<button role="menuitem" onclick={pick(addSubtask)}><IconSubtask size={18} />{t('detail.addSubtask')}</button>{/if}
    {#if indent}<button role="menuitem" onclick={pick(indent)}><IconIndent size={18} />{t('task.indent')}</button>{/if}
    {#if outdent}<button role="menuitem" onclick={pick(outdent)}><IconOutdent size={18} />{t('task.outdent')}</button>{/if}
    <button role="menuitem" aria-keyshortcuts="Delete" onclick={pick(() => deleteTask(task.id))}><IconTrash size={18} />{t('detail.delete')}<kbd aria-hidden="true">{t('task.deleteKey')}</kbd></button>
    {#if targets.length > 1}
      <hr />
      <div role="group" aria-label={t('move.action')}>
        {#each targets as e (e.list.id)}
          {@const here = e.list.id === task.listId}
          <button role="menuitemradio" aria-checked={here} onclick={pick(() => here || moveTasks([task.id], e.list.id, listName(e)))}>
            <span class="mark">{#if here}<IconCheck size={16} />{/if}</span><span class="name">{listName(e)}</span>
          </button>
        {/each}
      </div>
    {/if}
  </div>
{/if}

<style>
  .menu {
    position: fixed;
    z-index: 35;
    box-sizing: border-box;
    min-width: 230px;
    max-width: 300px;
    max-height: calc(100vh - 16px);
    overflow-y: auto;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow);
    outline: 0;
  }
  button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    padding: 9px 10px;
    border: 0;
    border-radius: 7px;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--hover);
    }
  }
  button > :global(svg) {
    flex: none;
    color: var(--muted);
  }
  kbd {
    margin-left: auto;
    font: inherit;
    font-size: 12px;
    color: var(--muted);
  }
  .mark {
    flex: none;
    display: grid;
    place-items: center;
    width: 18px;
    height: 18px;
    color: var(--accent);
  }
  .name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 0;
  }
</style>
