<script lang="ts">
  // The side bar: lists by group, their menus, dragging, and the row with new list, sync state and options.
  import {
    IconCalendarDue,
    IconCalendarMonth,
    IconChevronDown,
    IconCloudCheck,
    IconCloudExclamation,
    IconCloudOff,
    IconCloudUpload,
    IconCloudX,
    IconDots,
    IconFolderPlus,
    IconSettings,
    IconLayoutColumns,
    IconPin,
    IconPinFilled,
    IconPlus,
    IconSearch,
    IconUsers,
  } from '../icons/ui'
  import { promptDialog } from '../app/ask.svelte'
  import { lists, MAX_COLUMNS, route, syncStatus, tasks } from '../app/app.svelte'
  import { dueTasks } from '../app/due.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { canEdit, listName, sidebarOrder, type ListEntry } from '../lists/listStore'
  import { listIcon } from '../lists/typeIcons'
  import Count from './Count.svelte'
  import { dragSort, type DropTarget } from './dragSort'
  import { hold } from './hold'
  import ListSettings from './ListSettings.svelte'
  import { menuPop } from './motion'
  import NewListDialog from './NewListDialog.svelte'

  interface Props {
    all: ListEntry[]
    /** Ids of the lists shown as columns. */
    shown: string[]
    /** Slid in on a phone. */
    drawer: boolean
    open: (listId: string) => void
  }
  let { all, shown, drawer = $bindable(), open }: Props = $props()

  const groups = live(() => 0, () => lists.groups(), [])
  // Per-list index queries (like the list column) instead of a cursor over every task: measured 10,000 tasks, mark done ~950 → ~550 ms.
  const counts = live(
    () => all.map((e) => e.list.id),
    async (ids) => {
      const perList = await Promise.all(ids.map((id) => tasks.tasksOf(id)))
      return new Map(ids.map((id, i) => [id, perList[i].filter((x) => !x.done && x.parentId === null).length]))
    },
    new Map<string, number>(),
  )

  const due = dueTasks()
  const dueCount = $derived(due.current ? due.current.overdue.length + due.current.today.length : 0)

  const visible = $derived(sidebarOrder(all, groups.current))
  const archived = $derived(all.filter((e) => e.member.archived))
  const ungrouped = $derived(visible.filter((e) => !groups.current.some((g) => g.id === e.member.groupId)))

  const SyncIcon = { synced: IconCloudCheck, pending: IconCloudUpload, offline: IconCloudOff, error: IconCloudExclamation, signedOut: IconCloudX }
  const syncLabel = $derived(syncStatus() && t(`sync.${syncStatus()}`))

  let archivedOpen = $state(false)
  let groupMenu = $state<string | null>(null)
  let creating = $state(false)
  let opened = $state(0)
  /** The list whose settings are open. */
  let settingsOf = $state<string | null>(null)

  function toggleColumn(id: string) {
    const ids = shown.includes(id) ? shown.filter((x) => x !== id) : [...shown, id]
    if (ids.length && ids.length <= MAX_COLUMNS) route.go({ listIds: ids, taskId: route.current.taskId })
  }
  async function newGroup() {
    const name = await promptDialog({ title: t('shell.newGroup'), label: t('shell.groupName'), confirmLabel: t('dialog.save') })
    if (name) await lists.createGroup(name)
  }
  async function renameGroup(id: string, current: string) {
    groupMenu = null
    const name = await promptDialog({ title: t('shell.renameGroup'), label: t('shell.groupName'), value: current, confirmLabel: t('dialog.save') })
    if (name) lists.renameGroup(id, name)
  }
  function removeGroup(id: string) {
    groupMenu = null
    lists.removeGroup(id)
  }
  /** Alt+Up/Down moves the focused list; focus follows it to its new place after the re-render. */
  async function onSideKey(e: KeyboardEvent, id: string) {
    if (!e.altKey || (e.key !== 'ArrowUp' && e.key !== 'ArrowDown')) return
    e.preventDefault()
    if (!(await lists.move(id, e.key === 'ArrowUp' ? 'up' : 'down'))) return
    requestAnimationFrame(() => document.querySelector<HTMLElement>(`[data-list-id="${id}"]`)?.focus())
  }
  // Dropped on a list: take its place and group. Dropped on a group header: join that group.
  function dropList(id: string, target: DropTarget) {
    if ('into' in target) lists.setGroup(id, target.into)
    else lists.moveTo(id, target.id, target.place)
  }
</script>

<svelte:window
  onkeydown={(e) => e.key === 'Escape' && (groupMenu = null)}
  onclick={() => (groupMenu = null)}
/>

{#snippet item(e: ListEntry)}
  {@const id = e.list.id}
  {@const Icon = listIcon(e.list)}
  {@const movable = !e.member.archived}
  <li class="si tapline" class:on={shown.includes(id)} data-drop-id={movable ? id : undefined} data-drop-list={movable && canEdit(e.member) ? id : undefined} {@attach movable && dragSort(id, dropList, 'nav')}>
    <button class="sib tap" aria-current={shown[0] === id ? 'page' : undefined} title={listName(e)} data-list-id={id} onclick={() => open(id)} onkeydown={(ev) => onSideKey(ev, id)}
      {@attach hold(() => (settingsOf = id))}
      oncontextmenu={(ev) => {
        // The right mouse button is what holding is on a touch screen, where this event comes before the finger is lifted.
        if (!(ev instanceof PointerEvent) || ev.pointerType !== 'mouse') return
        ev.preventDefault()
        settingsOf = id
      }}
    >
      <Icon size={16} />
      <span class="nm">{listName(e)}</span>
      {#if counts.current.get(id)}<Count n={counts.current.get(id)!} />{/if}
      {#if (e.list.memberCount ?? 1) > 1}<span class="shared" role="img" title={t('shell.shared')} aria-label={t('shell.shared')}><IconUsers size={13} /></span>{/if}
    </button>
    <button
      class="tg colbtn"
      aria-pressed={shown.includes(id)}
      aria-label={t(shown.includes(id) ? 'shell.hideColumn' : 'shell.showColumn')}
      title={t(shown.includes(id) ? 'shell.hideColumn' : 'shell.showColumn')}
      disabled={!shown.includes(id) && shown.length >= MAX_COLUMNS}
      onclick={() => toggleColumn(id)}
    >
      <IconLayoutColumns size={16} />
    </button>
    <button
      class="tg pin"
      aria-pressed={e.member.pinned}
      aria-label={t(e.member.pinned ? 'shell.unpin' : 'shell.pin')}
      title={t(e.member.pinned ? 'shell.unpin' : 'shell.pin')}
      onclick={() => lists.setPinned(id, !e.member.pinned)}
    >
      {#if e.member.pinned}<IconPinFilled size={15} />{:else}<IconPin size={15} />{/if}
    </button>
  </li>
{/snippet}

<!-- Not inside the side bar: closed on a phone, it would hide the dialog too. -->
{#if settingsOf}<ListSettings listId={settingsOf} onclose={() => (settingsOf = null)} />{/if}
<!-- Keyed: opened again while it still fades out, Svelte would bring back the old one with its text. -->
{#key opened}
  {#if creating}<NewListDialog onclose={() => (creating = false)} oncreated={open} />{/if}
{/key}

<aside class="side" class:open={drawer} aria-label={t('shell.lists')}>
  <div class="brand">{t('app.name')}</div>
  <nav>
    <ul class="pages">
      {#each [['today', IconCalendarDue], ['calendar', IconCalendarMonth], ['search', IconSearch]] as const as [page, Icon] (page)}
        <li class="si tapline" class:on={route.current.page === page}>
          <button
            class="sib tap"
            aria-current={route.current.page === page ? 'page' : undefined}
            onclick={() => {
              drawer = false
              route.openPage(page)
            }}
          >
            <Icon size={16} /><span class="nm">{t(`${page}.title`)}</span>
            {#if page === 'today' && dueCount}<Count n={dueCount} />{/if}
          </button>
        </li>
      {/each}
    </ul>
    <ul>{#each ungrouped as e (e.list.id)}{@render item(e)}{/each}</ul>
    {#each groups.current as g (g.id)}
      <div class="ghr" data-drop-into={g.id}>
        <button class="gh wide" aria-expanded={!g.collapsed} onclick={() => lists.setGroupCollapsed(g.id, !g.collapsed)}>
          <IconChevronDown size={13} /><span class="nm">{g.name}</span>
        </button>
        <button
          class="tg"
          aria-label={t('shell.groupMenu', { name: g.name })}
          aria-haspopup="menu"
          aria-expanded={groupMenu === g.id}
          onclick={(ev) => {
            ev.stopPropagation()
            groupMenu = groupMenu === g.id ? null : g.id
          }}
        >
          <IconDots size={16} />
        </button>
        {#if groupMenu === g.id}
          <div class="gmenu" role="menu" transition:menuPop>
            <button role="menuitem" onclick={() => renameGroup(g.id, g.name)}>{t('shell.renameGroup')}</button>
            <button role="menuitem" class="danger" onclick={() => removeGroup(g.id)}>{t('shell.deleteGroup')}</button>
          </div>
        {/if}
      </div>
      {#if !g.collapsed}<ul class="gl">{#each visible.filter((e) => e.member.groupId === g.id) as e (e.list.id)}{@render item(e)}{/each}</ul>{/if}
    {/each}
    {#if archived.length}
      <button class="gh wide" aria-expanded={archivedOpen} onclick={() => (archivedOpen = !archivedOpen)}>
        <IconChevronDown size={13} />{t('shell.archived', { n: archived.length })}
      </button>
      {#if archivedOpen}<ul class="gl">{#each archived as e (e.list.id)}{@render item(e)}{/each}</ul>{/if}
    {/if}
  </nav>
  <div class="foot">
    <button class="newlist wide" aria-haspopup="dialog" onclick={() => (opened++, (creating = true))}><IconPlus size={16} />{t('shell.newList')}</button>
    {#if syncStatus()}
      {@const Icon = SyncIcon[syncStatus()!]}
      <button class="sync" class:pending={syncStatus() === 'pending'} aria-label={syncLabel} title={syncLabel} onclick={() => ((drawer = false), route.openSettings('account'))}><Icon size={18} /></button>
    {/if}
    <button class="gear" aria-label={t('shell.newGroup')} title={t('shell.newGroup')} onclick={newGroup}><IconFolderPlus size={18} /></button>
    <button
      class="gear"
      aria-label={t('options.title')}
      title={t('options.title')}
      aria-current={route.current.page === 'settings' ? 'page' : undefined}
      onclick={() => {
        drawer = false
        route.openSettings()
      }}
    >
      <IconSettings size={18} />
    </button>
  </div>
</aside>

<style>
  button {
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
    text-align: left;
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
  .side {
    width: 248px;
    flex: none;
    display: flex;
    flex-direction: column;
    background: var(--bg);
    border-right: 1px solid var(--line);
    padding: 18px 10px;
    overflow: auto;
  }
  .brand {
    font: 600 17px var(--font-display);
    letter-spacing: -0.02em;
    padding: 0 10px 14px;
  }
  nav {
    flex: 1;
  }
  .pages {
    margin-bottom: 8px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
  }
  .si {
    position: relative;
    display: flex;
    align-items: center;
    border-radius: 8px;
  }
  @media (hover: hover) {
    .si:hover {
      background: var(--tile);
    }
  }
  .si:global([data-drop='into']),
  .ghr:global([data-drop='into']) {
    border-radius: 8px;
    background: var(--tile);
    outline: 2px solid var(--accent);
  }
  .si.on::before {
    content: '';
    position: absolute;
    left: -10px;
    top: 8px;
    bottom: 8px;
    width: 3px;
    border-radius: 2px;
    background: var(--accent);
  }
  .sib {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 6px 10px;
    border-radius: 8px;
  }
  .sib :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .nm {
    /* Count and shared icon follow the name directly, not at the far edge. */
    flex: 0 1 auto;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .si.on .nm {
    font-weight: 600;
  }
  .shared {
    display: grid;
    color: var(--muted);
  }
  .tg {
    flex: none;
    width: 26px;
    height: 26px;
    margin-right: 2px;
    display: grid;
    place-items: center;
    border-radius: 6px;
    color: var(--muted);
    opacity: 0;
  }
  /* Pinned lists are buttons above the list on a narrow screen; here the side bar is always open. */
  @media (min-width: 900px) {
    .pin {
      display: none;
    }
  }
  .tg:disabled {
    cursor: default;
    color: var(--ring);
  }
  .tg:focus-visible,
  .tg[aria-pressed='true'] {
    opacity: 1;
  }
  @media (hover: hover) {
    .si:hover .tg {
      opacity: 1;
    }
  }
  .tg[aria-pressed='true'] {
    color: var(--accent);
  }
  @media (hover: none) {
    .tg {
      opacity: 1;
    }
  }
  .ghr {
    position: relative;
    display: flex;
    align-items: center;
  }
  .ghr .gh {
    flex: 1;
    min-width: 0;
    width: auto;
  }
  .ghr .tg[aria-expanded='true'] {
    opacity: 1;
  }
  @media (hover: hover) {
    .ghr:hover .tg {
      opacity: 1;
    }
  }
  .gmenu {
    position: absolute;
    right: 0;
    top: 100%;
    z-index: 5;
    min-width: 170px;
    padding: 4px;
    background: var(--surface);
    border: 1px solid var(--line);
    border-radius: 10px;
    box-shadow: var(--shadow);
  }
  .gmenu button {
    width: 100%;
    padding: 9px 10px;
    border-radius: 7px;
  }
  @media (hover: hover) {
    .gmenu button:hover {
      background: var(--hover);
    }
  }
  .gmenu .danger {
    color: var(--danger);
  }
  .gh {
    display: flex;
    align-items: center;
    gap: 6px;
    width: 100%;
    padding: 14px 10px 4px;
    font-size: 12px;
    font-weight: 600;
    color: var(--muted);
  }
  .gh :global(svg) {
    transition: transform 0.15s;
  }
  .gh[aria-expanded='false'] :global(svg) {
    transform: rotate(-90deg);
  }
  .gl {
    padding-left: 6px;
  }
  .foot {
    display: flex;
    align-items: center;
    gap: 4px;
    margin-top: 8px;
  }
  .gear {
    flex: none;
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 8px;
    color: var(--muted);
  }
  @media (hover: hover) {
    .gear:hover {
      background: var(--tile);
      color: var(--ink);
    }
  }
  .gear[aria-current='page'] {
    background: var(--tile);
    color: var(--accent);
  }
  .sync {
    flex: none;
    width: 28px;
    height: 36px;
    display: grid;
    place-items: center;
    color: var(--muted);
  }
  /* Changes wait for upload: the cloud breathes until the next round has sent them. */
  .sync.pending {
    animation: breathe 1.4s ease-in-out infinite;
  }
  @keyframes breathe {
    50% {
      opacity: 0.35;
    }
  }
  .newlist {
    flex: 1;
    display: flex;
    align-items: center;
    gap: 9px;
    padding: 8px 10px;
    border-radius: 8px;
    color: var(--muted);
  }
  @media (hover: hover) {
    .newlist:hover {
      background: var(--tile);
      color: var(--ink);
    }
  }

  @media (max-width: 899px) {
    .colbtn {
      display: none;
    }
    .tg {
      opacity: 1;
      width: 36px;
      height: 36px;
    }
    .tg[aria-pressed='false'] {
      color: var(--ring);
    }
    .sib {
      padding: 10px;
    }
    .side {
      position: fixed;
      z-index: 40;
      top: 0;
      bottom: 0;
      left: 0;
      width: min(300px, 86vw);
      padding-top: 24px;
      transform: translateX(-102%);
      visibility: hidden;
      transition:
        transform 0.25s cubic-bezier(0.2, 0.8, 0.2, 1),
        visibility 0.25s;
      box-shadow: var(--shadow);
    }
    .side.open {
      transform: none;
      visibility: visible;
    }
  }
</style>
