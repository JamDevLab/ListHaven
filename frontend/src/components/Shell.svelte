<script lang="ts">
  import { IconKeyboard, IconMenu2, IconSearch } from '../icons/ui'
  import { db, lists, MAX_COLUMNS, route } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { listName, sidebarOrder, type ListEntry } from '../lists/listStore'
  import { listIcon } from '../lists/typeIcons'
  import { DRAWER_EVENT } from './dragSort'
  import { buzz } from './haptic'
  import { settings } from '../settings/settings.svelte'
  import { turnTo } from './motion'
  import { swipe } from './swipe'
  import CalendarPage from './CalendarPage.svelte'
  import ListColumn from './ListColumn.svelte'
  import InvitePage from './InvitePage.svelte'
  import JoinPage from './JoinPage.svelte'
  import OptionsPage from './OptionsPage.svelte'
  import OidcPage from './OidcPage.svelte'
  import ResetPage from './ResetPage.svelte'
  import PullSync from './PullSync.svelte'
  import SearchPage from './SearchPage.svelte'
  import Sidebar from './Sidebar.svelte'
  import TodayPage from './TodayPage.svelte'

  // null until the first query returns, so an empty database is not mistaken for "no lists yet".
  const entries = live(() => 0, () => lists.all(), null as ListEntry[] | null)
  const all = $derived(entries.current ?? [])
  const visible = $derived(all.filter((e) => !e.member.archived))
  const shown = $derived(route.current.listIds.filter((id) => all.some((e) => e.list.id === id)).slice(0, MAX_COLUMNS))
  const currentEntry = $derived(all.find((e) => e.list.id === shown[0]))
  const pinned = $derived(visible.filter((e) => e.member.pinned))

  const page = $derived(route.current.page)
  const heading = $derived(page === 'today' || page === 'calendar' || page === 'search' ? t(`${page}.title`) : listName(currentEntry))

  const groups = live(() => 0, () => lists.groups(), [])
  const order = $derived(['today', 'calendar', 'search', ...sidebarOrder(all, groups.current).map((e) => e.list.id), 'settings'])
  const position = $derived(order.indexOf(page ?? shown[0]))
  // Before the new page is built, so it knows from which side it comes in.
  $effect.pre(() => turnTo(position))

  /** Swiping over the top bar or the add field: the list before or after this one. From a page such as Today, only on to the first list. */
  function step(by: 1 | -1) {
    const stops = sidebarOrder(all, groups.current).map((e) => e.list.id)
    const next = stops[stops.indexOf(shown[0]) + by]
    if (!next) return
    buzz()
    open(next)
  }

  const swipeLists = swipe({
    // Not beside other columns: there it would close them.
    enabled: () => settings.swipeLists === 'on' && matchMedia('(max-width: 899px)').matches,
    right: () => step(-1),
    left: () => step(1),
  })

  let drawer = $state(false)

  // Unknown or deleted lists in the address fall back to what exists, else to the first list.
  $effect(() => {
    if (!entries.current || !visible.length || route.current.page) return
    const wanted = route.current.listIds
    if (shown.length === wanted.length && shown.length > 0) return
    const fallback = { listIds: shown.length ? shown : [visible[0].list.id], taskId: null }
    // A list created a moment ago is in the database before the live list query sees it; only fall back for lists that are gone.
    Promise.all(wanted.map((id) => db.lists.get(id))).then((found) => {
      const allExist = wanted.length > 0 && wanted.length <= MAX_COLUMNS && found.every((l) => l && !l.deleted)
      if (!allExist && route.current.listIds === wanted) route.go(fallback, { replace: true })
    })
  })

  $effect(() => {
    const onDrawer = (e: Event) => (drawer = (e as CustomEvent<boolean>).detail)
    window.addEventListener(DRAWER_EVENT, onDrawer)
    return () => window.removeEventListener(DRAWER_EVENT, onDrawer)
  })

  function open(id: string) {
    drawer = false
    route.openList(id)
  }
</script>

<svelte:window onkeydown={(e) => e.key === 'Escape' && (drawer = false)} />

<div class="shell">
  {#if drawer}<button class="scrim" aria-label={t('shell.closeMenu')} onclick={() => (drawer = false)}></button>{/if}

  <Sidebar {all} {shown} bind:drawer {open} />

  <main>
    {#if page === 'settings'}
      <OptionsPage />
    {:else if page === 'invite'}
      <InvitePage token={route.current.token ?? ''} />
    {:else if page === 'oidc'}
      <OidcPage code={route.current.token ?? ''} />
    {:else if page === 'reset'}
      <ResetPage token={route.current.token ?? ''} />
    {:else if page === 'join'}
      <JoinPage token={route.current.token ?? ''} />
    {:else}
    {#if page !== 'search'}<PullSync />{/if}
    <div class="top" {@attach swipeLists}>
      <button class="ib" aria-label={t('shell.openMenu')} onclick={() => (drawer = true)}><IconMenu2 size={20} /></button>
      <h1><button onclick={() => (drawer = true)} title={heading}><span>{heading}</span></button></h1>
      {#if page !== 'search'}
        <button class="ib" aria-label={t('search.title')} onclick={() => route.openPage('search')}><IconSearch size={20} /></button>
      {/if}
    </div>
    {#if pinned.length}
      <ul class="strip" aria-label={t('shell.pinned')}>
        {#each pinned as e (e.list.id)}
          {@const Icon = listIcon(e.list)}
          <li>
            <button class="chip" class:on={shown[0] === e.list.id} title={listName(e)} onclick={() => open(e.list.id)}>
              <Icon size={15} />
              <span>{listName(e)}</span>
            </button>
          </li>
        {/each}
      </ul>
    {/if}
    {#if page !== 'search'}
      <button class="keys find" aria-label={t('search.label')} title={t('search.label')} onclick={() => route.openPage('search')}><IconSearch size={20} /></button>
    {/if}
    <button class="keys" aria-label={t('options.shortcuts')} title={t('options.shortcuts')} onclick={() => window.dispatchEvent(new CustomEvent('listhaven:shortcuts'))}><IconKeyboard size={20} /></button>
    {#if page === 'today'}
      <TodayPage />
    {:else if page === 'calendar'}
      <CalendarPage />
    {:else if page === 'search'}
      <SearchPage />
    {:else}
      <div class="cols" class:single={shown.length === 1}>
        {#each shown as id (id)}<ListColumn listId={id} {swipeLists} />{/each}
      </div>
    {/if}
    {/if}
  </main>
</div>

<style>
  .scrim:active:not(:disabled) {
    scale: none;
    box-shadow: none;
  }
  .shell {
    display: flex;
    height: 100dvh;
    background: var(--surface);
    color: var(--ink);
    overflow: hidden;
  }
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
  main {
    position: relative;
    flex: 1;
    min-width: 0;
    display: flex;
    flex-direction: column;
    height: 100%;
  }
  .cols {
    flex: 1;
    min-height: 0;
    display: flex;
  }
  .cols.single > :global(.col) {
    max-width: 720px;
  }
  .cols.single > :global(.col.wide) {
    max-width: 1200px;
  }
  .top,
  .strip,
  .keys,
  .scrim {
    display: none;
  }

  @media (min-width: 900px) {
    .keys {
      position: absolute;
      top: 20px;
      right: 18px;
      z-index: 1;
      display: grid;
      place-items: center;
      width: 32px;
      height: 32px;
      border-radius: 8px;
      color: var(--muted);
    }
    @media (hover: hover) {
      .keys:hover {
        background: var(--hover);
        color: var(--ink);
      }
    }
    .keys.find {
      right: 54px;
    }
    .cols:not(.single) > :global(.col:last-child > header) {
      padding-right: 72px;
    }
  }
  /* The keyboard button only where a keyboard is likely: a wide window with a mouse. */
  @media (min-width: 900px) and (pointer: coarse) {
    .keys:not(.find) {
      display: none;
    }
  }
  /* A single list is at most 720px wide: only in a narrower window does it reach the buttons. */
  @media (min-width: 900px) and (max-width: 1076px) {
    .cols.single > :global(.col > header) {
      padding-right: 72px;
    }
  }

  /* The same for a board, which is at most 1200px wide. */
  @media (min-width: 900px) and (max-width: 1556px) {
    .cols.single > :global(.col.wide > header) {
      padding-right: 72px;
    }
  }

  @media (max-width: 899px) {
    .top {
      display: flex;
      align-items: center;
      gap: 4px;
      padding: 8px 8px 4px 12px;
    }
    .top h1 {
      flex: 1;
      min-width: 0;
      font-size: 22px;
    }
    .top h1 button {
      display: flex;
      align-items: center;
      gap: 6px;
      max-width: 100%;
      height: 40px;
    }
    .top h1 span {
      overflow: hidden;
      text-overflow: ellipsis;
      white-space: nowrap;
    }
    .top .ib {
      width: 40px;
      height: 40px;
      display: grid;
      place-items: center;
      color: var(--muted);
    }
    .strip {
      display: flex;
      gap: 6px;
      overflow-x: auto;
      padding: 2px 14px 8px;
      scrollbar-width: none;
    }
    .chip {
      height: 32px;
      padding: 0 12px;
      border-radius: 16px;
      background: var(--tile);
      font-size: 13.5px;
      font-weight: 500;
      display: inline-flex;
      align-items: center;
      gap: 6px;
      max-width: 60vw;
      white-space: nowrap;
    }
    .chip span {
      overflow: hidden;
      text-overflow: ellipsis;
    }
    .chip.on {
      background: var(--accent);
      color: var(--on-accent);
    }
    /* Only the first list shows on a phone; the others stay in the address for a wide screen. */
    .cols > :global(.col:not(:first-child)) {
      display: none;
    }
    .scrim {
      display: block;
      position: fixed;
      inset: 0;
      z-index: 30;
      border-radius: 0;
      background: rgba(10, 14, 25, 0.4);
    }
  }
</style>
