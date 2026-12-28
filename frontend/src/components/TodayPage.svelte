<script lang="ts">
  import { IconChevronDown } from '../icons/ui'
  import { lists } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { dueTasks } from '../app/due.svelte'
  import { t } from '../i18n/i18n'
  import { settings } from '../settings/settings.svelte'
  import FoundTasks from './FoundTasks.svelte'
  import Overview from './Overview.svelte'

  const entries = live(() => 0, () => lists.all(), [])
  const due = dueTasks()
  const nextOpen = $derived(settings.nextDays === 'show')
</script>

<Overview title={t('today.title')}>
  {#if due.current}
    {@const { overdue, today, next } = due.current}
    {#if overdue.length}
      <h3 class="overdue">{t('today.overdue')}</h3>
      <FoundTasks found={overdue} entries={entries.current} />
    {/if}
    {#if today.length}
      {#if overdue.length}<h3>{t('today.title')}</h3>{/if}
      <FoundTasks found={today} entries={entries.current} />
    {:else if !overdue.length}
      <p>{t('today.empty')}</p>
    {/if}
    {#if next.length}
      <h3>
        <button class="wide" aria-expanded={nextOpen} onclick={() => (settings.nextDays = nextOpen ? 'hide' : 'show')}>
          <IconChevronDown size={13} />{t('today.next', { n: next.length })}
        </button>
      </h3>
      {#if nextOpen}<FoundTasks found={next} entries={entries.current} />{/if}
    {/if}
  {/if}
</Overview>

<style>
  h3 {
    margin: 0;
    padding: 14px 0 2px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .overdue {
    color: var(--danger);
  }
  button {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    min-height: 32px;
    padding: 0;
    border: 0;
    background: none;
    font-weight: inherit;
    text-align: left;
    cursor: pointer;
  }
  button :global(svg) {
    transition: transform 0.15s;
  }
  button[aria-expanded='false'] :global(svg) {
    transform: rotate(-90deg);
  }
  p {
    padding: 16px 0;
    margin: 0;
    color: var(--muted);
  }
</style>
