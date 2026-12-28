<script lang="ts">
  import { untrack } from 'svelte'
  import type { Attachment } from 'svelte/attachments'
  import { SvelteSet } from 'svelte/reactivity'
  import { IconChevronDown, IconDots, IconLayoutGrid, IconList, IconPlus, IconUser, IconX } from '../icons/ui'
  import { deleteDoneTasks, moveTasks, offerUndo, setDone, uncheckAllTasks } from '../app/undo.svelte'
  import { lists, optionText, route, tasks, text, typeOf, ui } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import { t } from '../i18n/i18n'
  import { account, accountState } from '../account/account.svelte'
  import { mineOf, mineOnly } from '../lists/mineOnly.svelte'
  import { membersOf, nameIn } from '../lists/memberNames.svelte'
  import { LOCAL_USER } from '../db/db'
  import { canEdit, listName, SHOPPING_MS } from '../lists/listStore'
  import { arrangeTasks, DONE_COLUMN, groupOf } from '../listtypes/arrange'
  import { resetEveryOf } from '../listtypes/reset'
  import type { Task } from '../tasks/task'
  import { settings } from '../settings/settings.svelte'
  import { dragSort, type AwayTarget, type DropTarget } from './dragSort'
  import { claimSwipeHint, dismissSwipeHint } from './hint'
  import { pageIn, menuPop, receive, rowFlip, send } from './motion'
  import AddPhotos from './AddPhotos.svelte'
  import Board from './Board.svelte'
  import ListSettings from './ListSettings.svelte'
  import MoveDialog from './MoveDialog.svelte'
  import PasteInto from './PasteInto.svelte'
  import PhotoTiles from './PhotoTiles.svelte'
  import ShoppingTiles from './ShoppingTiles.svelte'
  import TaskRow from './TaskRow.svelte'

  /** `swipeLists` goes on the add field: at the bottom of a phone it is the easiest place to swipe. */
  let { listId, swipeLists }: { listId: string; swipeLists: Attachment<HTMLElement> } = $props()

  const entries = live(() => 0, () => lists.all(), [])
  const items = live(() => listId, (id) => tasks.tasksOf(id), [])
  const starredIds = live(() => 0, () => tasks.starredIds(), [])

  const entry = $derived(entries.current.find((e) => e.list.id === listId))
  const members = membersOf(() => [listId])
  // The names for assigned tasks.
  const isShared = $derived((entry?.list.memberCount ?? 1) > 1 && accountState().kind === 'signedIn')
  $effect(() => {
    if (isShared) void account.members(listId)
  })
  const mine = $derived(isShared && mineOnly.has(listId))
  const readOnly = $derived(!canEdit(entry?.member))
  const type = $derived(typeOf(entry?.list))
  const sort = $derived(entry?.member.viewSort ?? 'own')
  const shopping = $derived(type.id === 'shopping')
  // shortcut: the clock is only read when the list changes; a timer if "is shopping" ever stays too long.
  const shopper = $derived.by(() => {
    const { shoppingAt, shoppingBy } = entry?.list ?? {}
    return shoppingAt && Date.now() - shoppingAt < SHOPPING_MS && shoppingBy !== LOCAL_USER ? nameIn(members.current.get(listId), shoppingBy) : undefined
  })
  const starred = $derived(new Set(starredIds.current))
  const arrangement = $derived(arrangeTasks(mine ? mineOf(items.current) : items.current, type, { sort, categoryOrder: entry?.list.categoryOrder, grouped: entry?.list.grouped }))
  // Indent attaches a task to the open task above it in its group, so the first one has nothing to attach to.
  const firstOpenIds = $derived(new Set(arrangement.sections.map((s) => s.tasks.find((n) => !n.task.done)?.task.id)))
  const openCount = $derived(arrangement.sections.reduce((n, s) => n + s.tasks.filter((x) => !x.task.done).length, 0))
  const groupField = $derived(type.fields.find((f) => f.key === type.groupBy))
  /** Without groups the row itself says what its heading would have said. */
  const groupName = (task: Task) => {
    const group = entry?.list.grouped === false && !type.board ? groupOf(task, type) : null
    return group === null ? undefined : optionText(groupField, group)
  }
  /** Only where the type has a rating: a task moved here from another list may still carry one. */
  const ratingOf = (task: Task) => (type.fields.some((f) => f.key === 'rating') && typeof task.attrs.rating === 'string' && task.attrs.rating) || undefined
  const doneCount = $derived(items.current.filter((x) => x.done && !x.deleted).length)
  const resetEvery = $derived(resetEveryOf(entry?.list, type))
  $effect(() => {
    const id = listId
    const every = resetEvery
    if (readOnly || every === 'off') return
    const run = () => tasks.resetIfDue(id, every)
    run()
    // An app left open overnight resets when it comes back to the front.
    const onShow = () => document.visibilityState === 'visible' && run()
    document.addEventListener('visibilitychange', onShow)
    return () => document.removeEventListener('visibilitychange', onShow)
  })
  const withSubs = $derived([...arrangement.sections.flatMap((s) => s.tasks), ...arrangement.done].filter((n) => n.subtasks.length))

  // shortcut: rows are rendered in pages of 200 as you scroll (no virtual list), so a fully scrolled
  // 10,000-task list still holds every row; switch to real virtual scrolling if that gets slow on phones.
  const PAGE = 200
  let doneOpen = $state(false)
  let limit = $state(PAGE)
  const shownSections = $derived.by(() => {
    let left = limit
    return arrangement.sections
      .map((s) => {
        const shown = s.tasks.slice(0, Math.max(0, left))
        left -= shown.length
        return { ...s, tasks: shown }
      })
      .filter((s) => s.tasks.length || type.board)
  })
  const shownDone = $derived(arrangement.done.slice(0, Math.max(0, limit - openCount)))
  const hasMore = $derived(openCount + (doneOpen || type.board ? arrangement.done.length : 0) > limit)

  /** Loads the next page when the marker below the rows comes near the screen. */
  function loadMore(el: HTMLElement) {
    const io = new IntersectionObserver((e) => e[0].isIntersecting && (limit += PAGE), { rootMargin: '600px' })
    io.observe(el)
    return () => io.disconnect()
  }

  // On this device: a JSON array of the lists not shown the way their type starts, so tiles for shopping and rows for a collection.
  const TILES_KEY = 'listhaven.tiles'
  const tileIds = (): string[] => {
    try {
      const ids = JSON.parse(localStorage.getItem(TILES_KEY) ?? '[]')
      return Array.isArray(ids) ? ids : []
    } catch {
      return []
    }
  }
  // Shell keys each column by list id, so the start value is read once on purpose.
  let switched = $state(untrack(() => tileIds().includes(listId)))
  const tiles = $derived((shopping || !!type.photoTiles) && switched !== !!type.photoTiles)
  function toggleTiles() {
    switched = !switched
    try {
      const ids = tileIds().filter((id) => id !== listId)
      localStorage.setItem(TILES_KEY, JSON.stringify(switched ? [...ids, listId] : ids))
    } catch {
      // storage unavailable: the choice just lasts until reload
    }
  }
  // Selection mode (to move several tasks at once): the picked task ids, null outside it.
  let selected = $state<SvelteSet<string> | null>(null)
  let moving = $state(false)
  const toggleSelected = (id: string) => void (selected!.delete(id) || selected!.add(id))

  // Dragging sorts within the own order, and within one category (dropping elsewhere would not show where it went).
  // To another list a task can be dragged in any order. With tasks hidden, a place between two rows is not a clear one.
  const canDrag = $derived(sort === 'own' && !mine && !readOnly && !selected)
  const dropTask = (id: string, target: DropTarget) => void ('id' in target && tasks.moveNextTo(id, target.id, target.place))
  const dropAway = (id: string, { list, ...at }: AwayTarget) => void moveTasks([id], list, listName(entries.current.find((e) => e.list.id === list)), at)

  // A board: the groups, then the done tasks. Its tasks can also be dragged when sorted by date or title; then only the column changes.
  const columns = $derived([
    ...shownSections.map((s, i) => ({ id: s.group!, title: optionText(groupField, s.group!), count: arrangement.sections[i].tasks.length, tasks: s.tasks })),
    { id: DONE_COLUMN, title: type.doneLabel ? text(type.doneLabel) : '', count: arrangement.done.length, tasks: shownDone },
  ])
  let width = $state(0)
  /** Below 200px a column is too narrow for titles; the 36 are the padding of the list. */
  const narrow = $derived(!!type.board && width - 36 < columns.length * 200)
  const swiping = $derived(narrow && settings.boardColumns === 'swipe')
  let board = $state<Board>()
  let active = $state(0)
  async function dropOnBoard(id: string, target: DropTarget) {
    const columnOf = (taskId: string) => arrangement.sections.find((s) => s.tasks.some((n) => n.task.id === taskId))?.group ?? DONE_COLUMN
    const to = 'into' in target ? target.into : columnOf(target.id)
    if (to !== DONE_COLUMN) return tasks.moveToGroup(id, type.groupBy!, to, 'id' in target ? target : canDrag ? 'end' : 'keep')
    const task = arrangement.sections.flatMap((s) => s.tasks).find((n) => n.task.id === id)?.task
    if (task) await setDone(id, task.title, true)
  }

  let settingsOpen = $state(false)
  let menuOpen = $state(false)
  let pasting = $state(false)
  let expanded = $state<Record<string, boolean>>({})
  let hint = $state(claimSwipeHint())

  const allExpanded = $derived(withSubs.length > 0 && withSubs.every((n) => expanded[n.task.id]))
  const toggleAll = () => (expanded = Object.fromEntries(withSubs.map((n) => [n.task.id, !allExpanded])))

  const sorts = [
    ['own', 'list.sortOwn'],
    ['due', 'list.sortDue'],
    ['title', 'list.sortTitle'],
  ] as const

  async function duplicate() {
    route.openList((await lists.duplicate(listId, t('list.copyName', { name: listName(entry) }))).id)
  }
  const goShopping = async () => offerUndo(t('undo.shopping'), await lists.goShopping(listId))
  const deleteDone = () => deleteDoneTasks(listId)
  async function uncheckAll() {
    if (await confirmDialog({ title: t('list.uncheckAllTitle'), message: t('list.uncheckAllMessage'), confirmLabel: t('list.uncheckAll') })) await uncheckAllTasks(listId)
  }
</script>

<svelte:window onclick={() => (menuOpen = false)} onkeydown={(e) => e.key === 'Escape' && (menuOpen ? (menuOpen = false) : !moving && (selected = null))} />

{#snippet rows(nodes: typeof arrangement.done)}
  {#if tiles && !selected && type.photoTiles}
    <PhotoTiles {nodes} {starred} {readOnly} members={members.current.get(listId)} ondrop={canDrag ? dropTask : undefined} onaway={dropAway} />
  {:else if tiles && !selected}
    <ShoppingTiles {nodes} {type} {starred} {readOnly} members={members.current.get(listId)} onaway={dropAway} />
  {:else}
    <ul>
      {#each nodes as node (node.task.id)}
        {@const id = node.task.id}
        {@const target = canDrag && (!node.task.done || !!type.doneInPlace)}
        {@const movable = !readOnly && !selected && (!node.task.done || !!type.doneInPlace || !!type.board)}
        <li class="slot" data-drop-id={target ? id : undefined} {@attach movable && (type.board ? dragSort(id, dropOnBoard, '.board', dropAway) : dragSort(id, dropTask, 'ul', dropAway))} animate:rowFlip in:receive={{ key: node.task.id }} out:send={{ key: node.task.id }}>
        <TaskRow
          {node}
          {starred}
          kind={groupName(node.task)}
          rating={ratingOf(node.task)}
          {shopping}
          canIndent={canDrag}
          tags={entry?.list.tags}
          members={members.current.get(listId)}
          {readOnly}
          hasTaskAbove={!firstOpenIds.has(node.task.id)}
          expanded={!selected && !!expanded[node.task.id]}
          selected={selected?.has(node.task.id)}
          onselect={selected ? () => toggleSelected(node.task.id) : undefined}
          ontoggle={() => (expanded[node.task.id] = !expanded[node.task.id])}
          ondrop={canDrag ? dropTask : undefined}
          onaway={dropAway}
          onindented={(id) => (expanded[id] = true)}
        />
        </li>
      {/each}
    </ul>
  {/if}
{/snippet}

{#if moving && selected}
  <MoveDialog
    taskIds={[...selected]}
    from={listId}
    onclose={() => (moving = false)}
    onmoved={() => {
      moving = false
      selected = null
    }}
  />
{/if}
{#if settingsOpen}<ListSettings {listId} onclose={() => (settingsOpen = false)} />{/if}

<section class="col" class:wide={type.board} in:pageIn|global aria-label={listName(entry)} data-list={listId} data-drop-list={readOnly ? undefined : listId}>
  <header>
    <div class="tt" class:swiping>
      <h2 title={listName(entry)}>{listName(entry)}</h2>
      <p class="sub">{t(mine ? 'list.mineCount' : 'list.openCount', { n: openCount })}{#if readOnly} · <span class="ro">{t('list.readOnly')}</span>{/if}{#if shopper} · {t('list.shopper', { name: shopper })}{/if}</p>
      {#if swiping}
        <!-- The select lies invisible over the pill: it opens the phone's own list, but its box cannot be styled well. -->
        <div class="jump">
          <span aria-hidden="true">{columns[active]?.title}</span><b aria-hidden="true">{columns[active]?.count}</b><IconChevronDown size={14} />
          <select aria-label={t('columns.go')} value={columns[active]?.id} onchange={(e) => board?.show(e.currentTarget.selectedIndex)}>
            {#each columns as c (c.id)}<option value={c.id}>{c.title} ({c.count})</option>{/each}
          </select>
        </div>
      {/if}
    </div>
    {#if isShared}
      <button class="ib" aria-pressed={mine} aria-label={t('list.mine')} title={t('list.mine')} onclick={() => void (mineOnly.delete(listId) || mineOnly.add(listId))}><IconUser size={18} /></button>
    {/if}
    {#if shopping || type.photoTiles}
      <button
        class="ib"
        aria-label={t(tiles ? 'list.viewList' : 'list.viewTiles')}
        title={t(tiles ? 'list.viewList' : 'list.viewTiles')}
        onclick={toggleTiles}
      >
        {#if tiles}<IconList size={18} />{:else}<IconLayoutGrid size={18} />{/if}
      </button>
    {/if}
    <div class="menuw">
      <button
        class="ib"
        aria-label={t('list.menu')}
        aria-haspopup="menu"
        aria-expanded={menuOpen}
        onclick={(e) => {
          e.stopPropagation()
          menuOpen = !menuOpen
        }}
      >
        <IconDots size={18} />
      </button>
      {#if menuOpen}
        <div class="menu" role="menu" transition:menuPop>
          {#each sorts as [value, label] (value)}
            <button role="menuitemradio" aria-checked={sort === value} onclick={() => lists.setViewSort(listId, value)}>
              <span class="dot" class:on={sort === value}></span>{t(label)}
            </button>
          {/each}
          <hr />
          {#if type.groupBy && !type.board && !readOnly}
            {@const on = entry?.list.grouped !== false}
            <button role="menuitemcheckbox" aria-checked={on} onclick={() => lists.setChoices(listId, { grouped: !on })}>
              <span class="dot" class:on></span>{t('list.grouped', { by: text(groupField!.label) })}
            </button>
            <hr />
          {/if}
          {#if narrow}
            <button role="menuitem" onclick={() => (settings.boardColumns = settings.boardColumns === 'swipe' ? 'stacked' : 'swipe')}>{t(settings.boardColumns === 'swipe' ? 'list.columnsStacked' : 'list.columnsBeside')}</button>
          {/if}
          {#if withSubs.length}
            <button role="menuitem" onclick={toggleAll}>{t(allExpanded ? 'list.collapseAll' : 'list.expandAll')}</button>
          {/if}
          {#if shopping && isShared && !readOnly}
            <button role="menuitem" onclick={goShopping}>{t('list.goShopping')}</button>
          {/if}
          <button role="menuitem" onclick={() => ((settingsOpen = true), (menuOpen = false))}>{t('list.settings')}</button>
          <button role="menuitem" onclick={duplicate}>{t('list.duplicate')}</button>
          {#if !readOnly}
            <button role="menuitem" onclick={() => (pasting = true)}>{t('newList.paste')}</button>
            <button role="menuitem" disabled={!items.current.length} onclick={() => (selected = new SvelteSet())}>{t('select.start')}</button>
          {/if}
          {#if !readOnly && type.reset}
            <button role="menuitem" disabled={!doneCount} onclick={uncheckAll}>{t('list.uncheckAll')}</button>
          {/if}
          {#if !readOnly}
            <button role="menuitem" class="danger" disabled={!arrangement.done.length} onclick={deleteDone}>{t('list.deleteDone')}</button>
          {/if}
        </div>
      {/if}
    </div>
  </header>

  {#if selected}
    <div class="selbar" data-busy role="toolbar" aria-label={t('select.start')}>
      <span>{t('select.count', { n: selected.size })}</span>
      <button class="go" disabled={!selected.size} onclick={() => (moving = true)}>{t('move.action')}</button>
      <button class="ib" aria-label={t('select.end')} onclick={() => (selected = null)}><IconX size={18} /></button>
    </div>
  {:else if !readOnly}
    <div class="addrow">
      <button class="add wide" onclick={() => (ui.addFor = listId)} {@attach swipeLists}>
        <IconPlus size={16} />{text(type.labels.newTask)}
      </button>
      {#if type.photoTiles && entry?.list.photos !== false}
        <AddPhotos {listId} atTop={!!entry?.list.addToTop} own={mine ? { assignee: LOCAL_USER } : {}} />
      {/if}
    </div>
  {/if}

  <div class="body" class:swipes={swiping} bind:clientWidth={width}>
    {#if hint && sort === 'own' && openCount > 1 && !type.board}
      <p class="hint">
        <span>{t('list.swipeHint')}</span>
        <button
          class="ib"
          aria-label={t('list.hintDismiss')}
          onclick={() => {
            hint = false
            dismissSwipeHint()
          }}
        >
          <IconX size={14} />
        </button>
      </p>
    {/if}

    {#if type.board}
      <Board bind:this={board} bind:active {columns} {rows} ondeletedone={!readOnly && arrangement.done.length ? deleteDone : undefined} layout={narrow ? settings.boardColumns : 'fit'} />
    {:else}
    {#each shownSections as section (section.group ?? '')}
      {#if section.group !== null}
        <h3 class="group">{optionText(groupField, section.group)}</h3>
      {:else if arrangement.sections.length > 1}
        <h3 class="group">{t('list.noCategory')}</h3>
      {/if}
      {@render rows(section.tasks)}
    {/each}

    {#if arrangement.sections.length === 0 && arrangement.done.length === 0}
      <p class="empty">{t(mine ? 'list.mineEmpty' : 'list.empty')}</p>
    {/if}

    {#if arrangement.done.length}
      <button class="fold wide" aria-expanded={doneOpen} onclick={() => (doneOpen = !doneOpen)}>
        <IconChevronDown size={13} />{type.doneLabel ? text(type.doneLabel).replace('{n}', String(arrangement.done.length)) : t('list.done', { n: arrangement.done.length })}
      </button>
      {#if doneOpen}{@render rows(shownDone)}{/if}
    {/if}
    {/if}

    {#if hasMore}
      <!-- Re-created per page, so a marker that is still on screen asks for the next page too. -->
      {#key limit}<div class="more" {@attach loadMore}></div>{/key}
    {/if}
  </div>
</section>

{#if pasting}<PasteInto {listId} own={mine ? { assignee: LOCAL_USER } : {}} onclose={() => (pasting = false)} />{/if}

<style>
  .col {
    flex: 1 1 0;
    min-width: 0;
    height: 100%;
    display: flex;
    flex-direction: column;
    padding: 0 18px;
    border-left: 1px solid var(--line);
    background: var(--surface);
  }
  .col:first-child {
    border-left: 0;
  }
  .col:global([data-drop='into']) {
    outline: 2px solid var(--accent);
    outline-offset: -2px;
  }
  header {
    display: flex;
    align-items: flex-start;
    gap: 4px;
    padding: 20px 0 8px;
  }
  .tt {
    flex: 1;
    min-width: 0;
  }
  h2 {
    font-size: 24px;
    line-height: 1.15;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .tt.swiping {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 4px 12px;
  }
  .tt.swiping h2 {
    flex-basis: 100%;
  }
  .jump {
    position: relative;
    display: flex;
    align-items: center;
    gap: 6px;
    max-width: 60%;
    height: 28px;
    padding: 0 8px 0 12px;
    border-radius: 14px;
    background: var(--tile);
    font-size: 13px;
    font-weight: 600;
  }
  .jump:active {
    background: color-mix(in srgb, var(--ink) 14%, var(--tile));
  }
  .jump span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .jump b {
    font-weight: 500;
    color: var(--muted);
  }
  .jump:focus-within {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .jump select {
    position: absolute;
    inset: -8px 0; /* higher than the pill, for the finger */
    width: 100%;
    opacity: 0;
    cursor: pointer;
  }
  .ro {
    font-weight: 600;
  }
  .sub {
    margin: 2px 0 0;
    font-size: 12.5px;
    color: var(--muted);
  }
  button {
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-align: left;
  }
  .ib {
    width: 32px;
    height: 32px;
    border-radius: 8px;
    display: grid;
    place-items: center;
    color: var(--muted);
    flex: none;
  }
  .ib[aria-pressed='true'] {
    background: color-mix(in srgb, var(--accent) 16%, transparent);
    color: var(--accent);
  }
  @media (hover: hover) {
    .ib:not([aria-pressed='true']):hover {
      background: var(--hover);
      color: var(--ink);
    }
  }
  .menuw {
    position: relative;
  }
  .menu {
    position: absolute;
    right: 0;
    top: 36px;
    z-index: 5;
    min-width: 220px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow);
  }
  .menu button {
    display: flex;
    align-items: center;
    gap: 8px;
    width: 100%;
    padding: 9px 10px;
    border-radius: 7px;
  }
  @media (hover: hover) {
    .menu button:hover:not(:disabled) {
      background: var(--hover);
    }
  }
  .menu button:disabled {
    color: var(--muted);
    cursor: default;
  }
  .menu .danger:not(:disabled) {
    color: var(--danger);
  }
  .menu hr {
    border: 0;
    border-top: 1px solid var(--line);
    margin: 4px 0;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    border: 1.5px solid var(--ring);
  }
  .dot.on {
    background: var(--accent);
    border-color: var(--accent);
  }
  .addrow {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 6px 0 10px;
  }
  .add {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 0 10px;
    height: 36px;
    border-radius: 9px;
    background: var(--bg);
    color: var(--muted);
  }
  @media (hover: hover) {
    .add:hover {
      background: var(--tile);
    }
  }
  .selbar {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 6px 0 10px;
    padding: 0 4px 0 12px;
    min-height: 36px;
    border-radius: 9px;
    background: var(--tile);
  }
  .selbar span {
    flex: 1;
  }
  .go {
    padding: 6px 12px;
    border-radius: 8px;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .go:disabled {
    opacity: 0.45;
    cursor: default;
  }
  /* Bleeds into the column padding so a swiped row stays visible. */
  .body {
    flex: 1;
    min-height: 0;
    overflow-x: hidden;
    overflow-y: auto;
    margin: 0 -18px;
    padding: 0 18px 40px;
  }
  /* With a mouse the scrollbar ends where the add field ends, right beside the rows. */
  @media (hover: hover) and (min-width: 900px) {
    .col:not(.wide) > .body {
      margin-right: 0;
      padding-right: 0;
    }
    .body::-webkit-scrollbar {
      width: 9px;
    }
    .body::-webkit-scrollbar-thumb {
      border-right: 0;
      border-radius: 6px 3px 3px 6px / 6px;
    }
    .col:not(.wide) > .body :global(:focus-visible) {
      outline-offset: -2px; /* outside it would be cut off at the edge */
    }
  }
  @media (max-width: 899px) {
    :global(:root[data-app]) .body {
      scrollbar-gutter: stable;
      padding-right: 10px; /* 14px with the scrollbar, so it takes no room from the rows */
    }
  }
  .body.swipes {
    padding-bottom: 0;
  }
  .body ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .group {
    margin: 0;
    padding: 14px 0 2px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .fold {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 14px 0 4px;
    font-size: 12.5px;
    font-weight: 600;
    color: var(--muted);
  }
  .fold :global(svg) {
    transition: transform 0.15s;
  }
  .fold[aria-expanded='false'] :global(svg) {
    transform: rotate(-90deg);
  }
  .empty {
    color: var(--muted);
    padding: 24px 0;
  }
  .hint {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 6px;
    padding: 4px 4px 4px 10px;
    border-radius: 8px;
    background: var(--tile);
    color: var(--muted);
    font-size: 12.5px;
  }
  .hint span {
    flex: 1;
  }
  @media (max-width: 899px) {
    .col {
      border: 0;
      padding: 0 14px;
    }
    header {
      padding: 4px 0 6px;
      align-items: center;
    }
    h2 {
      display: none;
    }
    .tt {
      display: flex;
      align-items: center;
      gap: 12px;
    }
    .sub {
      flex: none;
      margin: 0;
    }
    /* The top bar shows the list name; the add button moves to the thumb. */
    .addrow {
      order: 2;
      margin: 6px 0 14px;
    }
    .add {
      height: 44px;
      font-size: 16px;
    }
    .selbar {
      order: 2;
      min-height: 44px;
      margin: 6px 0 14px;
    }
    .body {
      order: 1;
      margin: 0 -14px;
      padding: 8px 14px 16px;
    }
  }
</style>
