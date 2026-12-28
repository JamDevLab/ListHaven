<script lang="ts">
  // Deleted tasks of a list, each with a button that brings it back.
  import { tasks } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { language, t } from '../i18n/i18n'
  import type { Task } from '../tasks/task'
  import { unfold } from './motion'

  let { listId }: { listId: string } = $props()

  const LIMIT = 100
  const gone = live(() => listId, (id) => tasks.deletedOf(id), [] as Task[])
  const day = (iso: string) => new Date(iso).toLocaleDateString(language, { dateStyle: 'medium' })
</script>

{#if gone.current.length}
  <ul>
    {#each gone.current.slice(0, LIMIT) as task (task.id)}
      <li out:unfold>
        <span>{task.title}{#if task.doneAt}<small>{t('detail.doneOn', { date: day(task.doneAt) })}</small>{/if}</span>
        <button type="button" aria-label={t('trash.restoreTask', { title: task.title })} onclick={() => tasks.restoreDeleted(task.id)}>{t('trash.restore')}</button>
      </li>
    {/each}
  </ul>
  {#if gone.current.length > LIMIT}<p>{t('trash.more', { n: LIMIT })}</p>{/if}
  <p>{t('trash.hint')}</p>
{:else}
  <p>{t('trash.empty')}</p>
{/if}

<style>
  ul {
    display: grid;
    gap: 4px;
    margin: 4px 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 4px 4px 4px 12px;
    border-radius: 10px;
    background: var(--tile);
  }
  span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
    font-size: 15px;
  }
  small {
    display: block;
    font-size: 12px;
    color: var(--muted);
  }
  button {
    min-height: 36px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--accent);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover:enabled {
      background: var(--hover);
    }
  }
  button:disabled {
    color: var(--muted);
    cursor: default;
  }
  p {
    margin: 4px 0 0;
    font-size: 12px;
    color: var(--muted);
  }
</style>
