<script lang="ts">
  // What is due in all lists, as a month with the tasks of one day below it, or as a week. Tasks can be dragged to another day.
  import { IconChevronLeft, IconChevronRight, IconPlus, IconRepeat } from '../icons/ui'
  import { lists, route } from '../app/app.svelte'
  import { currentDay, openDue } from '../app/due.svelte'
  import { live } from '../app/live.svelte'
  import { setDue } from '../app/undo.svelte'
  import { language, t } from '../i18n/i18n'
  import { settings } from '../settings/settings.svelte'
  import { byDay, monthOf, weekOf, type DayEntry } from '../tasks/calendar'
  import { addDays, addMonths } from '../tasks/recurrence'
  import AddAnywhere from './AddAnywhere.svelte'
  import { dragSort, type DropTarget } from './dragSort'
  import FoundTasks from './FoundTasks.svelte'
  import Overview from './Overview.svelte'
  import { swipe } from './swipe'

  const SHOWN = 3 // titles in a day of the month on wide screens, dots on a phone

  const now = currentDay()
  let day = $state(currentDay().current)
  let adding = $state<string | null>(null)
  let grid = $state<HTMLElement>()

  const month = $derived(settings.calendarView === 'month')
  const days = $derived(month ? monthOf(day) : weekOf(day))
  const entries = live(() => 0, () => lists.all(), [])
  const tasks = live(() => days.at(-1)!, openDue, [])
  const due = $derived(byDay(tasks.current, days[0], days.at(-1)!, now.current))

  const format = (d: string, options: Intl.DateTimeFormatOptions) => new Date(`${d}T12:00`).toLocaleDateString(language, options)
  const long = (d: string) => format(d, { weekday: 'long', day: 'numeric', month: 'long' })
  const heading = $derived(
    month
      ? format(day, { month: 'long', year: 'numeric' })
      : new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', year: 'numeric' }).formatRange(new Date(`${days[0]}T12:00`), new Date(`${days[6]}T12:00`)),
  )

  const turn = (by: 1 | -1) => (day = month ? addMonths(day, by, +day.slice(8)) : addDays(day, 7 * by))
  const drop = (id: string, target: DropTarget) => 'into' in target && void setDue(id, target.into, format(target.into, { day: 'numeric', month: 'long' }))
  const dragTo = (id: string) => dragSort(id, drop, '.cal')
  const swipePages = swipe({ enabled: () => true, right: () => turn(-1), left: () => turn(1) })

  function onkey(e: KeyboardEvent) {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[e.key]
    if (e.altKey || e.ctrlKey || e.metaKey) return
    if (step) day = addDays(day, step)
    else if (e.key === 'PageUp' || e.key === 'PageDown') turn(e.key === 'PageUp' ? -1 : 1)
    else return
    e.preventDefault() // the arrow keys change the list elsewhere
    requestAnimationFrame(() => grid?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus())
  }
</script>

{#snippet tasksOf(list: DayEntry[])}
  <FoundTasks found={list.filter((e) => !e.later).map((e) => e.task)} entries={entries.current} drag={dragTo} />
  {#each list.filter((e) => e.later) as { task } (task.id)}
    <button class="later wide" onclick={() => route.openTask(task.id)}><IconRepeat size={13} /><span>{task.title}</span>{task.dueTime ?? ''}</button>
  {/each}
{/snippet}

{#snippet add(d: string)}
  {#if d >= now.current}<button class="ib" aria-label={t('calendar.add', { day: long(d) })} title={t('calendar.add', { day: long(d) })} onclick={() => (adding = d)}><IconPlus size={18} /></button>{/if}
{/snippet}

<Overview title={t('calendar.title')} wide>
  <div class="cal">
    <div class="bar">
      <button class="ib" aria-label={t(month ? 'calendar.prevMonth' : 'calendar.prevWeek')} onclick={() => turn(-1)}><IconChevronLeft size={20} /></button>
      <button class="ib" aria-label={t(month ? 'calendar.nextMonth' : 'calendar.nextWeek')} onclick={() => turn(1)}><IconChevronRight size={20} /></button>
      <h3 aria-live="polite">{heading}</h3>
      <button class="now" disabled={day === now.current} onclick={() => (day = now.current)}>{t('date.today')}</button>
      <div class="seg" role="group" aria-label={t('calendar.view')}>
        {#each ['month', 'week'] as const as view (view)}
          <button aria-pressed={settings.calendarView === view} onclick={() => (settings.calendarView = view)}>{t(`calendar.${view}`)}</button>
        {/each}
      </div>
    </div>

    {#if month}
      <div class="names" aria-hidden="true">{#each days.slice(0, 7) as d (d)}<span>{format(d, { weekday: 'short' })}</span>{/each}</div>
      <div class="grid" bind:this={grid} {@attach swipePages}>
        {#each days as d (d)}
          {@const list = due.get(d) ?? []}
          <button
            class="day"
            class:out={d.slice(0, 7) !== day.slice(0, 7)}
            data-drop-into={d < now.current ? undefined : d}
            aria-pressed={d === day}
            aria-current={d === now.current ? 'date' : undefined}
            aria-label={list.length ? `${long(d)}, ${t('calendar.count', { n: list.length })}` : long(d)}
            tabindex={d === day ? 0 : -1}
            onclick={() => (day = d)}
            onkeydown={onkey}
          >
            <span class="num">{+d.slice(8)}</span>
            {#each list.slice(0, SHOWN) as e (e.task.id)}<span class="what" class:over={d < now.current} class:rep={e.later}>{e.task.title}</span>{/each}
            {#if list.length > SHOWN}<span class="rest">+{list.length - SHOWN}</span>{/if}
          </button>
        {/each}
      </div>
      <section aria-label={long(day)}>
        <h4>{long(day)}{@render add(day)}</h4>
        {@render tasksOf(due.get(day) ?? [])}
        {#if !due.get(day)?.length}<p>{t('calendar.empty')}</p>{/if}
      </section>
    {:else}
      <div class="week">
        {#each days as d (d)}
          <section aria-label={long(d)} data-drop-into={d < now.current ? undefined : d}>
            <h4 class:today={d === now.current}>{format(d, { weekday: 'short', day: 'numeric', month: 'short' })}{@render add(d)}</h4>
            {@render tasksOf(due.get(d) ?? [])}
          </section>
        {/each}
      </div>
    {/if}
  </div>
</Overview>

{#if adding}
  <AddAnywhere initial={{ title: '', note: '', dueDate: adding }} onclose={() => (adding = null)} />
{/if}

<style>
  button {
    border: 0;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .bar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px;
    padding: 4px 0 10px;
  }
  h3 {
    flex: 1;
    min-width: 130px;
    margin: 0 6px;
    font: 600 16px var(--font-display);
  }
  .ib {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 8px;
    color: var(--muted);
  }
  @media (hover: hover) {
    .ib:hover,
    .now:hover:enabled {
      background: var(--tile);
    }
  }
  .now {
    height: 36px;
    padding: 0 12px;
    border-radius: 9px;
  }
  .now:disabled {
    color: var(--muted);
    cursor: default;
  }
  .seg {
    display: inline-flex;
    padding: 3px;
    gap: 2px;
    border-radius: 10px;
    background: var(--tile);
  }
  .seg button {
    height: 30px;
    padding: 0 12px;
    border-radius: 8px;
  }
  .seg button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
  }
  .names,
  .grid {
    display: grid;
    grid-template-columns: repeat(7, minmax(0, 1fr));
  }
  .names {
    padding-bottom: 4px;
    font-size: 12px;
    text-align: center;
    color: var(--muted);
  }
  .grid {
    gap: 1px;
    border: 1px solid var(--line);
    border-radius: 12px;
    overflow: hidden;
    background: var(--line);
  }
  .day {
    display: flex;
    flex-direction: column;
    align-items: stretch;
    gap: 2px;
    min-height: 104px;
    padding: 4px;
    background: var(--surface);
    border-radius: 0;
    text-align: left;
    scale: 1 !important; /* the grid lines would show */
  }
  /* Pressed, the number gets a circle instead of the whole square a tint. */
  .day:active:not(:disabled) {
    box-shadow: none;
  }
  .day:active .num {
    box-shadow: inset 0 0 0 99px color-mix(in srgb, currentColor 14%, transparent);
    transition-duration: 0s;
  }
  @media (hover: hover) {
    .day:hover {
      background: var(--hover);
    }
  }
  .day:focus-visible {
    outline-offset: -2px;
  }
  .day.out .num {
    color: var(--ring);
  }
  .num {
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border-radius: 50%;
    font-size: 13px;
    transition: box-shadow 0.45s;
  }
  .day[aria-current] .num {
    font-weight: 700;
    color: var(--accent);
  }
  .day[aria-pressed='true'] .num {
    background: var(--accent);
    color: var(--on-accent);
  }
  .day:global([data-drop='into']),
  section:global([data-drop='into']) {
    background: var(--tile);
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  .what {
    padding: 1px 5px;
    border-radius: 5px;
    background: color-mix(in srgb, var(--accent) 14%, transparent);
    font-size: 12px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .what.over {
    background: color-mix(in srgb, var(--danger) 14%, transparent);
  }
  .what.rep {
    background: none;
    color: var(--muted);
  }
  .rest {
    padding: 0 5px;
    font-size: 11px;
    color: var(--muted);
  }
  h4 {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin: 0;
    padding: 10px 0 2px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  h4.today {
    color: var(--accent);
  }
  p {
    margin: 0;
    padding: 8px 0;
    color: var(--muted);
  }
  .week {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(240px, 100%), 1fr));
    gap: 0 18px;
  }
  .week section {
    min-height: 84px;
    border-top: 1px solid var(--line);
  }
  .later {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    min-height: 36px;
    padding: 4px 8px;
    border-radius: 8px;
    text-align: left;
    color: var(--muted);
  }
  @media (hover: hover) {
    .later:hover {
      background: var(--hover);
    }
  }
  .later span {
    flex: 1;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  @media (max-width: 899px) {
    .ib {
      width: 40px;
      height: 40px;
    }
    .bar {
      padding-top: 0;
    }
    /* No room for titles: a dot per task. */
    .day {
      flex-flow: row wrap;
      align-content: flex-start;
      justify-content: center;
      gap: 3px;
      min-height: 50px;
      padding: 4px 2px;
    }
    .num {
      margin: 0 20%;
    }
    .what {
      width: 6px;
      height: 6px;
      padding: 0;
      border-radius: 50%;
      background: var(--accent);
      text-indent: 10px;
    }
    .what.over {
      background: var(--danger);
    }
    .what.rep {
      background: var(--ring);
    }
    .rest {
      display: none;
    }
    .week section {
      min-height: 60px;
    }
  }
</style>
