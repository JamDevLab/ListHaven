<script lang="ts">
  import { IconSearch } from '../icons/ui'
  import { db, lists } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { listName } from '../lists/listStore'
  import { hasTags, mergeTags } from '../lists/tags'
  import { searchTasks } from '../tasks/overview'
  import FoundTasks from './FoundTasks.svelte'
  import TagPick from './TagPick.svelte'
  import Overview from './Overview.svelte'

  const LIMIT = 100
  const entries = live(() => 0, () => lists.all(), [])
  // shortcut: every task is held in memory while this page is open; add a word index if 10,000 tasks get slow on phones.
  const all = live(() => 0, () => db.tasks.toArray(), [])

  let query = $state('')
  let listId = $state('')
  /** The lists to search in: the chosen one, or all. */
  const within = $derived(entries.current.some((e) => e.list.id === listId) ? entries.current.filter((e) => e.list.id === listId) : entries.current)
  const tags = $derived(mergeTags(within.map((e) => e.list)))
  let picked = $state<string[]>([])
  const chosen = $derived(picked.filter((id) => tags.some((x) => x.id === id))) // the chosen list may not have it
  const searching = $derived(!!query.trim() || chosen.length > 0 || !!listId)
  const found = $derived.by(() => {
    const byId = new Map(within.map((e) => [e.list.id, e.list]))
    const known = all.current.filter((x) => !x.deleted && byId.has(x.listId) && hasTags(x, byId.get(x.listId)!.tags, chosen))
    if (query.trim()) return searchTasks(known, query)
    return searching ? [...known.filter((x) => !x.done), ...known.filter((x) => x.done)] : []
  })
</script>

<Overview title={t('search.title')}>
  <label>
    <IconSearch size={18} />
    <input type="search" aria-label={t('search.label')} placeholder={t(listId ? 'search.title' : 'search.label')} autocomplete="off" bind:value={query} {@attach (el) => el.focus()} />
  </label>
  <div class="filters">
    <select aria-label={t('share.list')} class:on={listId} bind:value={listId}>
      <option value="">{t('search.allLists')}</option>
      {#each entries.current as e (e.list.id)}<option value={e.list.id}>{listName(e)}</option>{/each}
    </select>
    {#if tags.length}
      <TagPick {tags} {chosen} label={t('tags.filter')} ontoggle={(id) => (picked = chosen.includes(id) ? chosen.filter((x) => x !== id) : [...chosen, id])} />
    {/if}
  </div>
  <p role="status">
    {#if searching}{found.length > LIMIT ? t('search.more', { n: found.length, shown: LIMIT }) : t(found.length ? 'search.count' : 'search.none', { n: found.length })}{/if}
  </p>
  <FoundTasks found={found.slice(0, LIMIT)} entries={entries.current} />
</Overview>

<style>
  label {
    display: flex;
    align-items: center;
    gap: 8px;
    height: 44px;
    padding: 0 12px;
    border-radius: 10px;
    background: var(--tile);
    color: var(--muted);
  }
  label:focus-within {
    outline: 2px solid var(--accent);
  }
  input {
    flex: 1;
    min-width: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--ink);
    font-size: 16px; /* smaller makes iOS zoom in */
  }
  .filters {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 10px;
  }
  /* The tags wrap together with the list choice. */
  .filters > :global([role='group']) {
    display: contents;
  }
  select {
    height: 30px;
    max-width: 200px;
    padding: 0 12px 0 14px;
    border: 1px solid var(--line);
    border-radius: 15px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    text-overflow: ellipsis;
    cursor: pointer;
  }
  select.on {
    border-color: var(--accent);
    background: color-mix(in srgb, var(--accent) 14%, var(--surface));
  }
  select:focus-visible {
    outline: 2px solid var(--accent);
    outline-offset: 1px;
  }
  p {
    min-height: 18px;
    margin: 8px 0 4px;
    font-size: 12.5px;
    color: var(--muted);
  }
  /* The same size and place as the add field of a list. */
  @media (min-width: 900px) {
    label {
      height: 36px;
      margin-top: 26px;
      padding: 0 10px;
    }
    input {
      font-size: 14px;
    }
  }
</style>
