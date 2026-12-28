<script lang="ts">
  // A date as one line that opens the month sheet: the due date with time and repeat, or a reminder of its own.
  import { IconBell, IconClock, IconX } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { isPast } from '../tasks/reminders'
  import { needReminders } from '../app/needReminders'
  import { quickDates } from './dates'
  import DueDialog, { type When } from './DueDialog.svelte'
  import { popIn } from './motion'
  import { dueLabel, repeatLabel } from './format'

  let {
    when,
    start = when,
    onchange,
    reminder = false,
    quick = false,
  }: { when: When; /** What the sheet opens with. */ start?: When; onchange: (when: When) => void; reminder?: boolean; /** Offer the next days as buttons. */ quick?: boolean } = $props()

  let open = $state(false)
  const days = quickDates(new Date())
  const picks = [
    { label: 'date.today', value: days.today },
    { label: 'date.tomorrow', value: days.tomorrow },
    { label: 'date.nextWeek', value: days.nextWeek },
  ]
  const label = $derived(t(reminder ? 'remind.title' : 'field.dueDate'))
  const text = $derived(when.date && [dueLabel(when.date, when.time || undefined).text, repeatLabel(when.rrule)].filter(Boolean).join(' · '))

  function set(next: When) {
    open = false
    onchange(next)
    if (next.date) void needReminders()
  }
  const clear = () => onchange({ date: '', time: '' })
</script>

{#if quick}
  <div class="quick" role="group" aria-label={t('field.dueDate')}>
    {#each picks as p (p.label)}
      <button type="button" class="chip" aria-pressed={when.date === p.value} onclick={() => (when.date === p.value ? clear() : set({ ...when, date: p.value, time: isPast(p.value, when.time) ? '' : when.time }))}>{t(p.label)}</button>
    {/each}
  </div>
{/if}
<div class="line tapline">
  {#if reminder}<IconBell size={22} />{:else}<IconClock size={22} />{/if}
  <button type="button" class={['open tap', { empty: !text }]} aria-label={text ? `${label}: ${text}` : undefined} onclick={() => (open = true)}>
    {#if text}{reminder ? `${label}: ${text}` : text}{:else}{t(reminder ? 'remind.add' : 'date.add')}{/if}
  </button>
  {#if text}<button type="button" class="x" in:popIn aria-label={t(reminder ? 'remind.clear' : 'date.clear')} onclick={clear}><IconX size={18} /></button>{/if}
</div>
{#if open}
  <DueDialog when={start} title={t(reminder ? 'remind.title' : 'date.title')} repeat={!reminder} onpick={set} onclose={() => (open = false)} />
{/if}

<style>
  .quick {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button {
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .chip {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--bg);
  }
  .chip[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
  .line {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 12px;
    min-height: 44px;
    color: var(--muted);
  }
  .line > :global(svg) {
    flex: none;
  }
  .open {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0;
    text-align: left;
    font-size: 15px;
  }
  .empty {
    color: var(--muted);
  }
  .x {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;
    color: var(--muted);
  }
  button:disabled {
    cursor: default;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
