<script lang="ts">
  // A day on a month sheet, with the time and the repeat below it. Nothing changes until "Done".
  import { untrack } from 'svelte'
  import { IconChevronLeft, IconChevronRight, IconClock, IconRepeat, IconX } from '../icons/ui'
  import { language, t } from '../i18n/i18n'
  import { monthOf } from '../tasks/calendar'
  import { addDays, addMonths } from '../tasks/recurrence'
  import { fromTimestamp, isPast } from '../tasks/reminders'
  import { quickDates } from './dates'
  import Dialog from './Dialog.svelte'
  import { repeatLabel } from './format'
  import { popIn, turnIn, unfold } from './motion'
  import RepeatDialog from './RepeatDialog.svelte'
  import TimeDialog from './TimeDialog.svelte'

  export interface When {
    date: string
    time: string
    rrule?: string
  }
  let { when, title, repeat = true, dayOnly = false, onpick, onclose }: { when: When; title: string; repeat?: boolean; dayOnly?: boolean; onpick: (when: When) => void; onclose: () => void } = $props()

  const { today, tomorrow } = quickDates(new Date())
  const start = untrack(() => when)
  let date = $state(start.date || today)
  let time = $state(start.time)
  let rrule = $state(start.rrule)
  let chosen = $state(!!start.date)
  let clock = $state(false)
  let repeating = $state(false)
  let grid = $state<HTMLElement>()

  const days = $derived(monthOf(date))
  /** An overdue task keeps its date while only the repeat changes. */
  const late = $derived(isPast(date, time) && !(date === start.date && time === start.time))
  const format = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00`).toLocaleDateString(language, options)

  /** Which way the month last turned. */
  let by = $state(0)
  const month = $derived(date.slice(0, 7))

  function pick(day: string) {
    by = Math.sign(+day.slice(0, 7).replace('-', '') - +month.replace('-', ''))
    date = day
    chosen = true
  }
  const ahead = (day: string) => pick(day < today ? today : day)
  const turn = (by: 1 | -1) => ahead(addMonths(date, by, +date.slice(8)))

  /** A time without a chosen day means the next time the clock shows it. */
  function setTime(at: string) {
    if (!chosen) date = isPast(today, at) ? tomorrow : today
    time = at
  }

  function onkey(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (step) ahead(addDays(date, step))
    else if (e.key === 'PageUp' || e.key === 'PageDown') turn(e.key === 'PageUp' ? -1 : 1)
    else return
    e.preventDefault()
    requestAnimationFrame(() => grid?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus())
  }
</script>

<Dialog {title} {onclose} width={360} float>
  <div class="month">
    <button type="button" class="turn" aria-label={t('calendar.prevMonth')} disabled={month <= today.slice(0, 7)} onclick={() => turn(-1)}><IconChevronLeft size={24} /></button>
    <h3 aria-live="polite">{format(date, { month: 'long', year: 'numeric' })}</h3>
    <button type="button" class="turn" aria-label={t('calendar.nextMonth')} onclick={() => turn(1)}><IconChevronRight size={24} /></button>
  </div>
  <div class="grid names" aria-hidden="true">{#each days.slice(0, 7) as d (d)}<span>{format(d, { weekday: 'narrow' })}</span>{/each}</div>
  {#key month}
    <div class="grid days" bind:this={grid} in:turnIn={{ by }}>
      {#each days as d (d)}
        {#if d.slice(0, 7) === month}
          <button
            type="button"
            aria-label={format(d, { weekday: 'long', day: 'numeric', month: 'long' })}
            aria-pressed={d === date}
            disabled={d < today && d !== start.date}
            aria-current={d === today ? 'date' : undefined}
            tabindex={d === date ? 0 : -1}
            data-autofocus={d === date || undefined}
            onclick={() => pick(d)}
            onkeydown={onkey}>{+d.slice(8)}</button>
        {:else}<span></span>{/if}
      {/each}
    </div>
  {/key}

  {#if !dayOnly}
    <div class="line tapline">
      <IconClock size={22} />
      <button type="button" class="set tap" aria-label={time ? `${t('field.dueTime')}: ${time}` : undefined} onclick={() => (clock = true)}>{time || t('time.set')}</button>
      {#if time}<button type="button" class="turn" in:popIn aria-label={t('time.clear')} onclick={() => (time = '')}><IconX size={18} /></button>{/if}
    </div>
    {#if late}<p role="status" transition:unfold>{t('time.past')}</p>{/if}
    {#if repeat}
      <div class="line tapline">
        <IconRepeat size={22} />
        <button type="button" class="set tap" aria-label={rrule ? `${t('repeat.title')}: ${repeatLabel(rrule)}` : undefined} onclick={() => (repeating = true)}>{repeatLabel(rrule) || t('repeat.title')}</button>
        {#if rrule}<button type="button" class="turn" in:popIn aria-label={t('repeat.clear')} onclick={() => (rrule = undefined)}><IconX size={18} /></button>{/if}
      </div>
    {/if}
  {/if}

  {#snippet footer()}
    <div class="buttons">
      <button type="button" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="button" disabled={late} onclick={() => onpick({ date, time, rrule })}>{t('date.done')}</button>
    </div>
  {/snippet}
</Dialog>
{#if clock}
  <TimeDialog
    value={time}
    after={chosen && date === today ? fromTimestamp(Date.now()).time : undefined}
    onpick={(at) => {
      clock = false
      setTime(at)
    }}
    onclose={() => (clock = false)}
  />
{/if}
{#if repeating}
  <RepeatDialog
    when={{ date, time, rrule }}
    onpick={(to) => {
      repeating = false
      pick(to.date)
      ;({ time, rrule } = to)
    }}
    onclose={() => (repeating = false)}
  />
{/if}

<style>
  button {
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  .month {
    display: flex;
    align-items: center;
  }
  h3 {
    flex: 1;
    margin: 0;
    font: 600 17px var(--font-display);
    text-align: center;
  }
  .turn {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    padding: 0;
    border-radius: 50%;
    color: var(--muted);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(7, 1fr);
    justify-items: center;
  }
  .names {
    padding: 6px 0;
    font-size: 13px;
    color: var(--muted);
  }
  .days {
    grid-auto-rows: 42px;
    min-height: 252px; /* six weeks: the lines below stay in place */
    align-items: center;
  }
  .days button {
    width: 40px;
    height: 40px;
    padding: 0;
    border-radius: 50%;
    font-size: 15px;
  }
  /* A tap would leave the hover colour behind. */
  @media (hover: hover) {
    button:not(.set):enabled:hover {
      background: var(--hover);
    }
  }
  .days [aria-current] {
    color: var(--accent);
    font-weight: 700;
  }
  .days [aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
    animation: chosen 0.22s cubic-bezier(0.3, 1.5, 0.5, 1);
  }
  @keyframes chosen {
    from {
      scale: 0.7;
    }
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  p {
    margin: 0 0 12px;
    color: var(--danger);
    font-size: 13px;
  }
  .line {
    display: flex;
    align-items: center;
    gap: 16px;
    min-height: 52px;
    margin: 0 -16px;
    padding: 0 16px;
    border-top: 1px solid var(--line);
    color: var(--muted);
  }
  .line > :global(svg) {
    flex: none;
  }
  .set {
    flex: 1;
    min-height: 44px;
    padding: 0;
    text-align: left;
    font-size: 16px;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .buttons button {
    height: 40px;
    padding: 0 16px;
    border-radius: 20px;
    color: var(--accent);
    font-weight: 600;
  }
  button:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
