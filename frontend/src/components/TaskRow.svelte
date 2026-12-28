<script lang="ts">
  import { IconChevronDown, IconDots, IconStar, IconStarFilled, IconSubtask, IconRepeat, IconLink } from '../icons/ui'
  import IconCheck from '../icons/IconCheck.svelte'
  import Avatar from './Avatar.svelte'
  import { db, quantityText, route, tasks, ui } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { itemIcon } from '../icons/icons'
  import type { TaskNode } from '../listtypes/arrange'
  import type { Member } from '../account/api'
  import { memberIn, nameIn } from '../lists/memberNames.svelte'
  import { tagsOf, type Tag } from '../lists/tags'
  import { assigneeOf } from '../tasks/reminders'
  import { photoOf } from '../photos/photo'
  import type { Task } from '../tasks/task'
  import { linkHost, webUrl } from '../tasks/link'
  import { dueLabel } from './format'
  import { slide } from 'svelte/transition'
  import { buzz } from './haptic'
  import { hold } from './hold'
  import { markTick, rowSlide } from './motion'
  import { swipe } from './swipe'
  import { dragSort, type AwayTarget, type DropTarget } from './dragSort'
  import { settings } from '../settings/settings.svelte'
  import { setDone } from '../app/undo.svelte'

  interface Props {
    node: TaskNode
    starred: Set<string>
    shopping: boolean
    /** Swiping and Tab only work in the list's own order. */
    canIndent: boolean
    /** An open task sits above this one in the list's own order (needed to indent). */
    hasTaskAbove: boolean
    /** Viewers cannot change the task: no checkbox toggle. */
    readOnly?: boolean
    expanded: boolean
    ontoggle: () => void
    /** Where the task is, on pages that show several lists. */
    place?: string
    /** What kind of entry it is, in a list without groups. */
    kind?: string
    /** The own rating, 1 to 5. */
    rating?: string
    /** The tags of the task's list. */
    tags?: Tag[]
    /** The members of the task's list. */
    members?: Member[]
    /** Selection mode: whether this task is picked; undefined outside it. */
    selected?: boolean
    onselect?: () => void
    /** Set when subtasks can be sorted by dragging. */
    ondrop?: (id: string, target: DropTarget) => void
    /** A subtask was dragged to another list. */
    onaway?: (id: string, target: AwayTarget) => void
    /** Called with a task id after it became a subtask, so the column can show it. */
    onindented: (taskId: string) => void
  }
  let { node, starred, shopping, canIndent, hasTaskAbove, readOnly = false, expanded, place, kind, rating, tags, members, selected, onselect, ondrop, onaway, ontoggle, onindented }: Props = $props()

  const task = $derived(node.task)
  const subs = $derived(node.subtasks)
  // The ring still counts every subtask; the setting only decides which ones are listed.
  const listedSubs = $derived(settings.doneSubtasks === 'hide' ? subs.filter((s) => !s.done) : subs)
  const doneSubs = $derived(subs.filter((s) => s.done).length)
  const progress = $derived(subs.length && !task.done ? (doneSubs / subs.length) * 100 : 0)
  const due = $derived(task.dueDate ? dueLabel(task.dueDate, task.dueTime) : null)
  const Icon = $derived(itemIcon(task))
  const own = $derived(tagsOf(task, tags))
  const quantity = $derived(quantityText(task.attrs))
  const firstLine = (note?: string) => note?.split('\n').find((l) => l.trim())?.replace(/[*_`#>]/g, '')

  // The moved row is re-created elsewhere in the list; give focus back once it exists.
  function refocus(id: string, frame = 0) {
    // Frame 0-1: the old row may still be in the DOM; after that retry until the new one holds focus.
    const el = frame < 2 ? null : document.querySelector<HTMLElement>(`[data-task-id="${id}"]`)
    el?.focus()
    if (document.activeElement !== el && frame < 15) requestAnimationFrame(() => refocus(id, frame + 1))
  }
  async function indent(id: string) {
    if (!(await tasks.indent(id))) return
    buzz()
    const parentId = (await db.tasks.get(id))?.parentId
    if (parentId) onindented(parentId)
    refocus(id)
  }
  async function outdent(id: string) {
    if (!(await tasks.outdent(id))) return
    buzz()
    refocus(id)
  }

  const openMove = (t: Task) => () => (ui.move = { id: t.id, listId: t.listId })
  const saving = new Set<string>()
  /** Ticking draws the mark and the line at once; the lists show the result when that is done (tickLeft). */
  async function toggle(row: HTMLElement, t: Task) {
    if (saving.has(t.id)) return // a second tap would tick a repeating task twice
    if (t.done) row.classList.remove('ticking')
    else {
      row.classList.add('ticking')
      markTick()
      buzz()
    }
    saving.add(t.id)
    try {
      await setDone(t.id, t.title, !t.done)
    } finally {
      // A row that stays (subtask, repeating task) shows its real state again.
      setTimeout(() => (saving.delete(t.id), row.classList.remove('ticking')), 400)
    }
  }

  // Tab only changes the level when that is possible; otherwise it keeps moving focus as usual.
  function key(e: KeyboardEvent, t: Task, isSub: boolean) {
    if (e.key !== 'Tab' || !canIndent || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.shiftKey && isSub) outdent(t.id)
    else if (!e.shiftKey && !isSub && !t.done && subs.length === 0 && hasTaskAbove) indent(t.id)
    else return
    e.preventDefault()
  }
</script>

{#snippet labels(shown: Tag[], kind?: string, rating?: string)}
  {#if shown.length || kind || rating}
    <span class="tags">
      {#if kind}<span class="tag plain">{kind}</span>{/if}
      {#each shown as tag (tag.id)}<span class="tag" data-color={tag.color}>{tag.name}</span>{/each}
      {#if rating}<span class="tag plain rating" role="img" aria-label={t('task.rating', { n: rating })}><IconStarFilled size={12} />{rating}/5</span>{/if}
    </span>
  {/if}
{/snippet}

{#snippet who(x: Task)}
  {@const id = assigneeOf(x)}
  {#if id && members && members.length > 1}
    {@const label = t('assign.to', { name: nameIn(members, id) ?? t('assign.unknown') })}
    {#if readOnly || selected !== undefined}
      <span class="who" role="img" aria-label={label} title={label}><Avatar person={memberIn(members, id)} /></span>
    {:else}
      <button class="who" aria-label={label} title={label} onclick={() => (ui.assign = { listId: x.listId, value: id, onpick: (who) => tasks.assign(x.id, who) })}><Avatar person={memberIn(members, id)} /></button>
    {/if}
  {/if}
{/snippet}

{#snippet pic(x: Task)}
  {@const photo = photoOf(x)}
  {#if photo}
    <button class="pic" aria-label={t('photo.openOf', { title: x.title })} onclick={() => (ui.photo = { ...photo, listId: x.listId, title: x.title })}><img src={photo.thumb} alt="" draggable="false" /></button>
  {/if}
{/snippet}

{#snippet more(x: Task, level: { indent?: () => unknown; outdent?: () => unknown })}
  {#if !readOnly && selected === undefined}
    {@const open = ui.rowMenu?.task.id === x.id}
    <button class="star more" aria-haspopup="menu" aria-expanded={open} aria-label={t('task.menu')} title={t('task.menu')}
      onclick={(e) => (ui.rowMenu = open ? null : { task: x, button: e.currentTarget, sorted: canIndent && !x.done, ...level })}
    ><IconDots size={17} /></button>
  {/if}
{/snippet}

{#snippet link(x: Task)}
  {@const url = webUrl(x.attrs.link)}
  {#if url && selected === undefined}
    <a class="star link" href={url} target="_blank" rel="noopener noreferrer" draggable="false" aria-label={t('task.openLink', { host: linkHost(url) })} title={linkHost(url)}><IconLink size={17} /></a>
  {/if}
{/snippet}

{#snippet star(x: Task)}
  {@const on = starred.has(x.id)}
  <button class="star" aria-pressed={on} aria-label={t(on ? 'task.unstar' : 'task.star')} onclick={() => tasks.setStar(x.id, !on)}>
    {#if on}<IconStarFilled size={17} />{:else}<IconStar size={17} />{/if}
  </button>
{/snippet}

{#snippet ring(t: Task, pct: number, label: string)}
  <button class="cb" role="checkbox" aria-checked={t.done} aria-label={label} disabled={readOnly}
    onclick={(e) => toggle(e.currentTarget.parentElement!, t)}
  >
    <span class="ck" style:--p="{pct}%"><IconCheck size={13} /></span>
  </button>
{/snippet}

<div class="task" class:done={task.done} class:shop={shopping}>
  <div
    class="row tapline"
    {@attach canIndent && swipe({ enabled: () => !task.done, right: () => indent(task.id), left: () => outdent(task.id), can: (side) => side === 'right' && !subs.length && hasTaskAbove })}
    {@attach !readOnly && selected === undefined && hold(openMove(task))}
  >
    {#if selected === undefined}
      {@render ring(task, progress, t(task.done ? 'task.markOpen' : 'task.markDone', { title: task.title }))}
    {:else}
      <input type="checkbox" class="sel" checked={selected} aria-label={t('select.task', { title: task.title })} onchange={onselect} />
    {/if}
    {#if shopping}<span class="itile"><Icon size={20} /></span>{/if}
    <button class="body tap" data-task-id={task.id} onclick={() => (onselect ? onselect() : route.openTask(task.id))} onkeydown={(e) => key(e, task, false)}>
      <span class="text">
        <span class="ttl"><span>{task.title}</span></span>
        {#if firstLine(task.note)}<span class="note">{firstLine(task.note)}</span>{/if}
        {#if place || quantity || subs.length || due || task.rrule}
          <span class="meta">
            {#if place}<span>{place}</span>{/if}
            {#if quantity}<span>{quantity}</span>{/if}
            {#if subs.length}
              <span aria-label={t('task.subtaskProgress', { done: doneSubs, total: subs.length })}>
                <IconSubtask size={13} />{doneSubs}/{subs.length}
              </span>
            {/if}
            {#if due}<span class={task.done ? '' : due.state}>{due.text}</span>{/if}
            {#if task.rrule}<span aria-label={t('task.repeats')}><IconRepeat size={13} /></span>{/if}
          </span>
        {/if}
        {@render labels(own, kind, rating)}
      </span>
    </button>
    {@render pic(task)}
    {@render who(task)}
    {@render link(task)}
    {#if listedSubs.length && selected === undefined}
      <button class="exp" aria-expanded={expanded} aria-label={t(expanded ? 'task.collapse' : 'task.expand')} onclick={ontoggle}>
        <IconChevronDown size={15} />
      </button>
    {/if}
    {@render more(task, { indent: canIndent && !task.done && !subs.length && hasTaskAbove ? () => indent(task.id) : undefined })}
    {@render star(task)}
  </div>

  {#if expanded && listedSubs.length}
    <ul class="subs" transition:slide={{ duration: 150 }}>
      {#each listedSubs as sub (sub.id)}
        {@const id = sub.id}
        <li class="sr" class:done={sub.done} data-drop-id={ondrop ? id : undefined} {@attach ondrop && dragSort(id, ondrop, 'ul', onaway)} in:rowSlide out:rowSlide>
          <div class="row tapline" {@attach canIndent && swipe({ enabled: () => true, right: () => {}, left: () => outdent(sub.id), can: (side) => side === 'left' })} {@attach !readOnly && hold(openMove(sub))}>
            {@render ring(sub, 0, t(sub.done ? 'task.markOpen' : 'task.markDone', { title: sub.title }))}
            <button class="body tap" data-task-id={sub.id} onclick={() => route.openTask(sub.id)} onkeydown={(e) => key(e, sub, true)}>
              <span class="text">
                <span class="ttl"><span>{sub.title}</span></span>
                {#if sub.dueDate}
                  {@const d = dueLabel(sub.dueDate, sub.dueTime)}
                  <span class="meta"><span class={sub.done ? '' : d.state}>{d.text}</span></span>
                {/if}
                {@render labels(tagsOf(sub, tags))}
              </span>
            </button>
            {@render pic(sub)}
            {@render who(sub)}
            {@render link(sub)}
            {@render more(sub, { outdent: canIndent ? () => outdent(sub.id) : undefined })}
            {@render star(sub)}
          </div>
        </li>
      {/each}
    </ul>
  {/if}
</div>

<style>
  .task {
    list-style: none;
    border-radius: 8px;
  }
  .row {
    display: flex;
    align-items: flex-start;
    border-radius: 8px;
    position: relative;
  }
  @media (hover: hover) {
    .row:hover {
      background: var(--hover);
    }
  }
  button {
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-align: left;
    border-radius: 8px;
  }
  .cb {
    flex: none;
    width: 32px;
    min-height: 32px;
    align-self: flex-start;
    display: grid;
    place-items: center;
  }
  .sel {
    flex: none;
    width: 18px;
    height: 18px;
    margin: 7px;
    accent-color: var(--accent);
  }
  .ck {
    --r: var(--ring);
    position: relative;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    display: grid;
    place-items: center;
    color: transparent;
    transition:
      background 0.18s,
      box-shadow 0.45s;
  }
  /* The ring: a conic gradient clipped to a 2px band; --p is the done share of subtasks. */
  .ck::before {
    content: '';
    position: absolute;
    inset: 0;
    border-radius: 50%;
    background: conic-gradient(var(--accent) var(--p), var(--r) 0);
    mask: radial-gradient(farthest-side, transparent calc(100% - 2px), #000 calc(100% - 1.5px));
  }
  @media (hover: hover) {
    .cb:hover .ck {
      --r: var(--accent);
    }
  }
  /* Pressed, the ring gets a round halo instead of the button's tint. */
  .cb:active:not(:disabled) {
    box-shadow: none;
  }
  .cb:active:not(:disabled) .ck {
    --r: var(--accent);
    box-shadow: 0 0 0 7px color-mix(in srgb, var(--accent) 18%, transparent);
    transition-duration: 0.18s, 0s;
  }
  .done > .row .ck,
  .sr.done .ck,
  .row:global(.ticking) .ck {
    background: var(--accent);
    color: var(--on-accent);
  }
  .done > .row .ck::before,
  .sr.done .ck::before,
  .row:global(.ticking) .ck::before {
    opacity: 0;
  }
  .row:global(.ticking) .ck {
    animation: pop 0.25s cubic-bezier(0.3, 1.6, 0.5, 1);
  }
  @keyframes pop {
    50% {
      transform: scale(1.25);
    }
  }
  .ck :global(svg) {
    position: relative;
  }
  .row:global(.ticking) .ck :global(path) {
    stroke-dasharray: 22; /* the length of the check mark */
    animation: draw 0.2s ease-out;
  }
  @keyframes draw {
    from {
      stroke-dashoffset: 22;
    }
  }
  /* A background instead of text-decoration: it can grow, and runs through all lines of a long title. */
  .task:not(.done) > .row:global(.ticking) .ttl > span,
  .sr:not(.done) > .row:global(.ticking) .ttl > span {
    background: linear-gradient(currentColor, currentColor) 0 55% / 100% 1px no-repeat;
    animation: strike 0.2s ease-out;
  }
  @keyframes strike {
    from {
      background-size: 0 1px;
    }
  }
  .body {
    flex: 1;
    min-width: 0;
    padding: 6px 0;
    /* On the button, not on the row: Chrome can leave the inside of a container dead to clicks after `inert` was lifted. */
    container-type: inline-size;
  }
  .text {
    display: flex;
    flex-direction: column;
  }
  .ttl {
    font-size: 14px;
    line-height: 20px;
    font-weight: 500;
    overflow-wrap: anywhere;
  }
  .done > .row .ttl,
  .sr.done .ttl {
    color: var(--muted);
    text-decoration: line-through;
    text-decoration-color: var(--ring);
    font-weight: 400;
  }
  .note {
    font-size: 12px;
    line-height: 16px;
    color: var(--muted);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .meta {
    display: flex;
    flex-wrap: wrap;
    gap: 2px 10px;
    font-size: 12px;
    line-height: 16px;
    color: var(--muted);
  }
  .meta > span {
    display: inline-flex;
    align-items: center;
    gap: 3px;
  }
  .tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
    padding: 2px 0;
  }
  .tag {
    gap: 5px;
    padding: 0 8px 0 6px;
    border-radius: 9px;
    background: color-mix(in srgb, var(--tag) 14%, transparent);
    font-size: 12px;
    line-height: 18px;
    overflow-wrap: anywhere;
  }
  .plain {
    padding: 0 8px;
    background: var(--tile);
    color: var(--muted);
  }
  .plain::before {
    content: none;
  }
  .rating {
    display: inline-flex;
    align-items: center;
    gap: 3px;
    white-space: nowrap;
  }
  .done > .row .tag,
  .sr.done .tag {
    opacity: 0.6;
  }
  /* Where the row is wide enough (not in a board column), the tags stand at its end and take no line of their own. */
  @container (min-width: 380px) {
    .text:has(> .tags) {
      display: grid;
      grid-template-columns: minmax(0, 1fr) fit-content(45%);
      column-gap: 12px;
      align-content: start;
    }
    .tags {
      grid-area: 1 / 2 / span 3;
      align-self: start;
      justify-content: flex-end;
      padding: 1px 6px 1px 0;
    }
  }
  .meta .overdue {
    color: var(--danger);
    font-weight: 500;
  }
  .meta .today {
    color: var(--accent);
    font-weight: 500;
  }
  .exp,
  .star {
    flex: none;
    width: 30px;
    height: 32px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  @media (hover: hover) {
    .exp:hover {
      color: var(--ink);
    }
  }
  .exp :global(svg) {
    transition: transform 0.15s;
  }
  .exp[aria-expanded='false'] :global(svg) {
    transform: rotate(-90deg);
  }
  .who {
    flex: none;
    width: 30px;
    height: 32px;
    display: grid;
    place-items: center;
  }
  .pic {
    flex: none;
    align-self: center;
    margin: 2px 4px;
    cursor: zoom-in;
  }
  .pic img {
    display: block;
    width: 36px;
    height: 36px;
    border-radius: 8px;
    object-fit: cover;
  }
  .done > .row .pic,
  .sr.done .pic {
    opacity: 0.6;
  }
  .star {
    color: var(--ring);
    opacity: 0;
  }
  .link {
    color: var(--muted);
    opacity: 1;
  }
  @media (hover: hover) {
    .star:hover {
      color: var(--muted);
    }
  }
  .star[aria-pressed='true'] {
    color: var(--accent);
    opacity: 1;
  }
  .star:focus-visible,
  .more[aria-expanded='true'] {
    opacity: 1;
  }
  .more[aria-expanded='true'] {
    color: var(--ink);
  }
  @media (hover: hover) {
    .row:hover .star {
      opacity: 1;
    }
  }
  @media (hover: none) {
    .star {
      opacity: 1;
    }
    /* Without a mouse: hold the row to move it, tap it for the rest. */
    .more {
      display: none;
    }
  }
  .itile {
    flex: none;
    width: 28px;
    height: 28px;
    margin: 2px 8px 2px 2px;
    border-radius: 8px;
    background: var(--tile);
    color: var(--muted);
    display: grid;
    place-items: center;
  }
  .shop .body {
    padding: 5px 0;
  }
  .subs {
    margin: 0;
    padding: 0 0 6px 32px;
  }
  .sr {
    list-style: none;
  }
  .sr .cb {
    width: 28px;
    min-height: 30px;
  }
  .sr .ck {
    width: 16px;
    height: 16px;
  }
  .sr .ttl {
    font-size: 13px;
    line-height: 18px;
    font-weight: 400;
  }
  .sr .body {
    padding: 6px 0;
  }
  @media (max-width: 899px) {
    .cb,
    .star {
      width: 38px;
    }
    .cb {
      min-height: 44px;
    }
    .sel {
      margin: 13px 10px;
    }
    .star,
    .exp {
      height: 44px;
    }
    .body,
    .shop .body {
      padding: 11px 0;
    }
    .itile {
      margin-top: 8px;
    }
    .ttl {
      font-size: 15.5px;
      line-height: 22px;
    }
    .note {
      font-size: 12.5px;
    }
    .sr .cb {
      width: 34px;
      min-height: 40px;
    }
    .sr .body {
      padding: 9px 0;
    }
    .sr .ttl {
      font-size: 14.5px;
      line-height: 22px;
    }
  }
</style>
