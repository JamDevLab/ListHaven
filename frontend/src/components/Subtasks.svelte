<script lang="ts">
  // The subtasks in the details of a task, and the field for a new one with an optional note.
  import { IconChevronDown, IconSubtask } from '../icons/ui'
  import { route, tasks, ui } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import type { Task } from '../tasks/task'
  import { popIn, rowSlide, unfold } from './motion'

  let { task, editable, typed = $bindable(false) }: { task: Task; editable: boolean; /** Something is entered but not added yet. */ typed?: boolean } = $props()

  const subtasks = live(
    () => task.listId,
    async (id) => (await tasks.tasksOf(id)).filter((s) => s.parentId === task.id).sort((a, b) => (a.position < b.position ? -1 : 1)),
    [],
  )
  let title = $state('')
  let note = $state('')
  let noteOpen = $state(false)
  $effect(() => {
    typed = !!(title.trim() || note.trim())
  })

  $effect(() => () => void (ui.subtaskOf = null))

  async function add(e?: Event) {
    e?.preventDefault()
    if (!title.trim()) return
    await tasks.add(task.listId, { title: title.trim(), parentId: task.id, note: note.trim() || undefined }, { at: 'bottom' })
    title = note = ''
    noteOpen = false
  }
</script>

<section aria-label={t('detail.subtasks')}>
  <IconSubtask size={22} />
  <div class="all">
    {#if subtasks.current.length}
      <ul>
        {#each subtasks.current as sub (sub.id)}
          <li class="tapline" in:rowSlide out:rowSlide>
            <input type="checkbox" aria-label={t('detail.done')} disabled={!editable} checked={sub.done} onchange={(e) => tasks.setDone(sub.id, e.currentTarget.checked)} />
            <button type="button" class={['sub tap', { done: sub.done }]} onclick={() => route.openTask(sub.id)}>{sub.title}</button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if editable}
      <form onsubmit={add}>
        <div class="add">
          <input aria-label={t('detail.addSubtask')} placeholder={t('detail.addSubtask')} autocomplete="off" data-autofocus={ui.subtaskOf === task.id ? '' : undefined} bind:value={title} />
          {#if typed || noteOpen}
            <button type="button" class="note" in:popIn aria-expanded={noteOpen} aria-label={t('detail.subtaskNote')} title={t('detail.subtaskNote')} onclick={() => (noteOpen = !noteOpen)}><IconChevronDown size={18} /></button>
          {/if}
        </div>
        {#if noteOpen}
          <textarea transition:unfold rows="3" aria-label={t('detail.subtaskNote')} placeholder={t('field.note')} bind:value={note} onkeydown={(e) => (e.ctrlKey || e.metaKey) && e.key === 'Enter' && add(e)}></textarea>
        {/if}
      </form>
    {/if}
  </div>
</section>

<style>
  section {
    display: flex;
    gap: 14px;
    color: var(--muted);
  }
  section > :global(svg) {
    flex: none;
    margin-top: 11px;
  }
  .all {
    flex: 1;
    min-width: 0;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  li {
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 12px;
  }
  .note :global(svg) {
    transition: rotate 0.2s;
  }
  li,
  .add {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
  }
  [type='checkbox'] {
    width: 18px;
    height: 18px;
    margin: 0;
    accent-color: var(--accent);
  }
  .add input,
  textarea {
    width: 100%;
    min-width: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 15px;
  }
  .add input {
    height: 44px;
    padding: 0;
  }
  .add input:focus-visible {
    outline: 0;
    box-shadow: 0 2px 0 -1px var(--accent);
  }
  textarea {
    box-sizing: border-box;
    padding: 8px 10px;
    border-radius: 9px;
    background: var(--bg);
    resize: vertical;
  }
  button {
    border: 0;
    background: none;
    padding: 0;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .sub {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    font-size: 15px;
    text-align: left;
    overflow-wrap: anywhere;
  }
  @media (hover: hover) {
    .sub:hover {
      text-decoration: underline;
    }
  }
  .sub.done {
    text-decoration: line-through;
    color: var(--muted);
  }
  .note {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    color: var(--muted);
  }
  .note[aria-expanded='true'] :global(svg) {
    rotate: 180deg;
  }
</style>
