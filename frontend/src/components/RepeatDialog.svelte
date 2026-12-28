<script lang="ts">
  // How a task repeats: every how many days, weeks, months or years, from when, and until when.
  import { untrack } from 'svelte'
  import { language, t } from '../i18n/i18n'
  import { addDays, addMonths, formatRepeat, MAX_INTERVAL, parseRepeat, type Freq } from '../tasks/recurrence'
  import Dialog from './Dialog.svelte'
  import DueDialog, { type When } from './DueDialog.svelte'
  import { isPast } from '../tasks/reminders'
  import { unfold } from './motion'
  import TimeDialog from './TimeDialog.svelte'

  let { when, onpick, onclose }: { when: When; onpick: (when: When) => void; onclose: () => void } = $props()

  const start = untrack(() => when)
  const old = parseRepeat(start.rrule)
  const weekday = (d: string) => new Date(`${d}T12:00Z`).getUTCDay()
  let date = $state(start.date)
  let time = $state(start.time)
  let interval = $state(old?.interval ?? 1)
  let freq = $state<Freq>(old?.freq ?? 'WEEKLY')
  /** Empty: the weekday of the date, whichever that is. */
  let picked = $state(old?.days ?? [])
  let end = $state<'never' | 'on' | 'after'>(old?.until ? 'on' : old?.count ? 'after' : 'never')
  let until = $state(old?.until ?? addMonths(start.date, 3, +start.date.slice(8)))
  let count = $state(old?.count ?? 10)
  let open = $state<'date' | 'time' | 'until' | null>(null)

  const days = $derived(picked.length ? picked : [weekday(date)])
  const freqs: Freq[] = ['DAILY', 'WEEKLY', 'MONTHLY', 'YEARLY']
  const weekdays = [1, 2, 3, 4, 5, 6, 0] // Monday first
  // 2024-01-07 was a Sunday.
  const dayName = (d: number, style: 'narrow' | 'long') => new Intl.DateTimeFormat(language, { weekday: style, timeZone: 'UTC' }).format(new Date(Date.UTC(2024, 0, 7 + d)))
  const long = (d: string) => new Date(`${d}T12:00`).toLocaleDateString(language, { day: 'numeric', month: 'long', year: 'numeric' })
  const whole = (value: string, max: number) => Math.min(max, Math.max(1, Math.floor(Number(value)) || 1))

  function toggle(day: number) {
    const next = days.includes(day) ? days.filter((d) => d !== day) : [...days, day]
    if (next.length) picked = next // one stays
  }

  /** A time that is over today starts with the next turn. */
  function setTime(at: string) {
    time = at
    if (!isPast(date, at) || isPast(date)) return
    if (freq === 'DAILY' || (freq === 'WEEKLY' && picked.length)) date = addDays(date, 1)
    else date = freq === 'WEEKLY' ? addDays(date, 7) : addMonths(date, freq === 'MONTHLY' ? 1 : 12, +date.slice(8))
  }

  function done() {
    let first = date
    // The first time is on one of the chosen weekdays too.
    if (freq === 'WEEKLY') while (!days.includes(weekday(first)) || (first !== date && isPast(first, time))) first = addDays(first, 1)
    const rrule = formatRepeat({
      freq,
      interval,
      days: days.length === 1 ? [] : days, // follows the date when that is moved
      monthDay: old?.monthDay,
      ...(end === 'on' && { until: until < first ? first : until }),
      ...(end === 'after' && { count }),
    })
    onpick({ date: first, time, rrule })
  }
  // It would send the form this dialog was opened from.
  const noSubmit = (e: KeyboardEvent) => e.key === 'Enter' && e.target instanceof HTMLInputElement && (e.preventDefault(), e.target.blur())
</script>

<Dialog page center width={400} title={t('repeat.title')} {onclose}>
  <div role="presentation" onkeydown={noSubmit}>
    <section>
      <h3>{t('repeat.every')}</h3>
      <div class="line">
        <input type="number" min="1" max={MAX_INTERVAL} aria-label={t('repeat.every')} value={interval} onchange={(e) => (e.currentTarget.value = String((interval = whole(e.currentTarget.value, MAX_INTERVAL))))} />
        <select class="grow" aria-label={t('repeat.unit')} bind:value={freq}>
          {#each freqs as f (f)}<option value={f}>{t(`repeat.${interval === 1 ? 'one' : 'unit'}.${f}`)}</option>{/each}
        </select>
      </div>
      {#if freq === 'WEEKLY'}
        <div class="days" transition:unfold role="group" aria-label={t('repeat.weekdays')}>
          {#each weekdays as d (d)}
            <button type="button" class="day" aria-label={dayName(d, 'long')} aria-pressed={days.includes(d)} onclick={() => toggle(d)}>{dayName(d, 'narrow')}</button>
          {/each}
        </div>
      {/if}
      <button type="button" class="box wide" aria-label={time ? `${t('field.dueTime')}: ${time}` : undefined} onclick={() => (open = 'time')}>{time || t('time.set')}</button>
    </section>
    <section>
      <h3>{t('repeat.start')}</h3>
      <button type="button" class="box wide" aria-label="{t('repeat.start')}: {long(date)}" onclick={() => (open = 'date')}>{long(date)}</button>
    </section>
    <section>
      <div class="ends" role="radiogroup" aria-label={t('repeat.end')}>
        <h3>{t('repeat.end')}</h3>
        <label><input type="radio" value="never" bind:group={end} />{t('repeat.never')}</label>
        <div class="line">
          <label><input type="radio" value="on" bind:group={end} />{t('repeat.on')}</label>
          <button type="button" class="box grow wide" class:off={end !== 'on'} onclick={() => ((end = 'on'), (open = 'until'))}>{long(until)}</button>
        </div>
        <div class="line">
          <label><input type="radio" value="after" bind:group={end} />{t('repeat.after')}</label>
          <input type="number" min="1" max="999" class:off={end !== 'after'} aria-label={t('repeat.times')} value={count} onfocus={() => (end = 'after')} onchange={(e) => (e.currentTarget.value = String((count = whole(e.currentTarget.value, 999))))} />
          {t('repeat.times')}
        </div>
      </div>
    </section>
  </div>
  {#snippet footer()}
    <div class="buttons">
      <button type="button" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="button" onclick={done}>{t('date.done')}</button>
    </div>
  {/snippet}
</Dialog>
{#if open === 'time'}
  <TimeDialog value={time} onpick={(at) => (setTime(at), (open = null))} onclose={() => (open = null)} />
{:else if open}
  <DueDialog
    dayOnly
    when={{ date: open === 'date' ? date : until, time: '' }}
    title={t(open === 'date' ? 'repeat.start' : 'repeat.end')}
    onpick={(to) => {
      if (open === 'date') date = to.date
      else until = to.date
      open = null
    }}
    onclose={() => (open = null)}
  />
{/if}

<style>
  section,
  .ends {
    display: grid;
    gap: 12px;
  }
  section {
    padding-bottom: 20px;
  }
  section + section {
    margin: 0 -16px;
    padding: 18px 16px 20px;
    border-top: 1px solid var(--line);
  }
  h3 {
    margin: 0;
    font-size: 14px;
    font-weight: 600;
  }
  .line,
  label {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  label {
    min-width: 92px;
    min-height: 44px;
  }
  [type='radio'] {
    width: 20px;
    height: 20px;
    margin: 0;
    accent-color: var(--accent);
  }
  .box,
  select,
  [type='number'] {
    box-sizing: border-box;
    height: 48px;
    padding: 0 14px;
    border: 1px solid var(--ring);
    border-radius: 8px;
    background: var(--surface);
    color: var(--ink);
    font: inherit;
    font-size: 16px;
    text-align: left;
    transition: color 0.2s;
  }
  [type='number'] {
    width: 76px;
    padding: 0 6px;
    text-align: center;
  }
  .grow {
    flex: 1;
    min-width: 0;
  }
  .off {
    color: var(--muted);
  }
  .days {
    display: flex;
    justify-content: space-between;
  }
  .day {
    width: 40px;
    height: 40px;
    padding: 0;
    border: 1px solid var(--ring);
    border-radius: 50%;
    background: none;
    color: var(--ink);
    font: inherit;
  }
  .day[aria-pressed='true'] {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
  button {
    cursor: pointer;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  .buttons button {
    height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: 20px;
    background: none;
    color: var(--accent);
    font: inherit;
    font-weight: 600;
  }
  button:focus-visible,
  input:focus-visible,
  select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
</style>
