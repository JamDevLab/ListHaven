<script lang="ts">
  // The columns of a board. Dropping on a column moves a task there.
  import type { Snippet } from 'svelte'
  import { t } from '../i18n/i18n'
  import { IconTrash } from '../icons/ui'
  import type { TaskNode } from '../listtypes/arrange'
  import Count from './Count.svelte'
  import { ms } from './motion'
  import { swipe } from './swipe'

  interface Props {
    /** `count` can be more than `tasks`: a long list shows its rows in pages. */
    columns: { id: string; title: string; count: number; tasks: TaskNode[] }[]
    /** `fit`: all beside each other; `swipe`: one after the other, changed by swiping over the dots; `stacked`: below each other. */
    layout: 'fit' | 'swipe' | 'stacked'
    rows: Snippet<[TaskNode[]]>
    /** Empties the last column; missing when there is nothing to delete. */
    ondeletedone?: () => void
    /** Index of the column in view (`swipe`). */
    active: number
  }
  let { columns, layout, rows, ondeletedone, active = $bindable() }: Props = $props()

  let strip: HTMLElement

  function onscroll() {
    const atEnd = strip.scrollLeft + strip.clientWidth >= strip.scrollWidth - 2
    const step = strip.children.length > 1 ? (strip.children[1] as HTMLElement).offsetLeft - (strip.children[0] as HTMLElement).offsetLeft : 1
    active = atEnd ? columns.length - 1 : Math.round(strip.scrollLeft / step)
  }
  /** Coming from the end of a long column, a short one would show nothing but its empty lower part. */
  function onscrollend() {
    const column = strip.children[active]
    const body = strip.parentElement!.parentElement!
    if (column.lastElementChild!.getBoundingClientRect().bottom < body.getBoundingClientRect().top + 40) body.scrollTop = 0
  }
  export const show = (i: number) => strip.children[i]?.scrollIntoView({ behavior: ms(1) ? 'smooth' : 'auto', inline: 'start', block: 'nearest' })
</script>

<div class="room">
  <div class="board {layout}" style:--n={columns.length} bind:this={strip} onscroll={layout === 'swipe' ? onscroll : undefined} onscrollend={layout === 'swipe' ? onscrollend : undefined}>
    {#each columns as c, i (c.id)}
      <section aria-label={c.title} data-drop-into={c.id}>
        <h3><span>{c.title}</span> <Count n={c.count} /></h3>
        {#if ondeletedone && i === columns.length - 1}
          <button class="clear" aria-label={t('list.deleteDone')} title={t('list.deleteDone')} onclick={ondeletedone}><IconTrash size={17} /></button>
        {/if}
        {@render rows(c.tasks)}
      </section>
    {/each}
  </div>
  {#if layout === 'swipe'}
    <nav {@attach swipe({ enabled: () => true, right: () => show(active - 1), left: () => show(active + 1) })} aria-label={t('columns.title')}>
      {#each columns as c, i (c.id)}
        <button aria-label={c.title} aria-current={i === active} onclick={() => show(i)}></button>
      {/each}
    </nav>
  {/if}
</div>

<style>
  .room {
    min-height: 100%;
    display: grid;
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: 1fr auto;
  }
  .board {
    display: grid;
    align-content: start;
    gap: 12px;
  }
  .fit {
    grid-template-columns: repeat(var(--n), minmax(0, 1fr));
    align-content: stretch;
  }
  /* As wide as the screen allows: 6px to its edge or, between two columns, a gap of 6px and 8px of the neighbour.
     The finger only scrolls up and down here: sideways it indents tasks. */
  .swipe {
    grid-auto-flow: column;
    grid-auto-columns: min(100% - 16px, 420px);
    align-content: stretch;
    gap: 6px;
    margin: 0 -14px;
    padding: 0 6px;
    overflow-x: auto;
    overscroll-behavior-x: contain;
    scroll-snap-type: x mandatory;
    scroll-padding: 0 14px;
    scrollbar-width: none;
    touch-action: pan-y;
  }
  .swipe section {
    scroll-snap-align: start;
  }
  section {
    position: relative;
    min-width: 0;
    min-height: 84px;
    padding: 0 10px 10px;
    border-radius: 12px;
    background: var(--bg);
  }
  .swipe section {
    padding: 0 6px 6px;
  }
  section:global([data-drop='into']) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  h3 {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 0;
    padding: 12px 4px 4px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  h3 span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .clear {
    position: absolute;
    top: 2px;
    right: 4px;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    .clear:hover {
      background: var(--hover);
      color: var(--danger);
    }
  }
  /* Stays in view while a long column is scrolled. */
  nav {
    position: sticky;
    bottom: 0;
    display: flex;
    justify-content: center;
    background: var(--surface);
  }
  nav button {
    display: grid;
    place-items: center;
    width: 28px;
    height: 40px;
    padding: 0;
    border: 0;
    background: none;
    cursor: pointer;
  }
  nav button::before {
    content: '';
    width: 7px;
    height: 7px;
    border-radius: 50%;
    background: var(--ring);
  }
  nav button[aria-current='true']::before {
    background: var(--accent);
  }
</style>
