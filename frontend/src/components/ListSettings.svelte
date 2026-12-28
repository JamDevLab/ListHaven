<script lang="ts">
  // Settings of one list; every field is saved the moment it changes. Longer parts open in a window of their own.
  import { accountState, account } from '../account/account.svelte'
  import { ApiError } from '../account/api'
  import { confirmDialog } from '../app/ask.svelte'
  import { db, lists, listTypeOf, route, suggestions, sync, tasks, text, typeOf } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { offerUndo } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { IconAdjustments, IconBasket, IconChevronRight, IconLayoutGrid, IconLayoutKanban, IconTag, IconTrash, IconUsers } from '../icons/ui'
  import { builtinListTypes } from '../listtypes/builtin'
  import { categoriesOf } from '../listtypes/categories'
  import type { Suggestion } from '../listtypes/suggestions'
  import { canEdit, listName } from '../lists/listStore'
  import { listIcon, typeIconName } from '../lists/typeIcons'
  import DeletedTasks from './DeletedTasks.svelte'
  import Dialog from './Dialog.svelte'
  import CategoriesSection from './CategoriesSection.svelte'
  import ColumnsSection from './ColumnsSection.svelte'
  import GroupSelect from './GroupSelect.svelte'
  import IconPicker from './IconPicker.svelte'
  import LearnedItems from './LearnedItems.svelte'
  import TagsSection from './TagsSection.svelte'
  import MembersSection from './MembersSection.svelte'
  import TidyFields from './TidyFields.svelte'

  let { listId, onclose }: { listId: string; onclose: () => void } = $props()

  const entries = live(() => 0, () => lists.all(), [])
  const entry = $derived(entries.current.find((e) => e.list.id === listId))
  const type = $derived(listTypeOf(entry?.list.listType ?? 'todo'))
  const withSuggestions = $derived(!!type.suggestions)
  const remembered = live(() => listId, (id) => suggestions.forList(id), [] as Suggestion[])
  const deleted = live(() => listId, async (id) => (await tasks.deletedOf(id)).length, 0)
  $effect(() => {
    if (withSuggestions) suggestions.ensureFilled(listId)
  })

  /** A type that resets by itself would silently reopen everything ticked before: ask first. */
  async function setType(e: Event & { currentTarget: HTMLSelectElement }) {
    const select = e.currentTarget
    const value = select.value
    const reset = entry?.list.resetEvery ?? listTypeOf(value).reset
    if (reset === 'daily' || reset === 'weekly') {
      const n = await db.tasks.where('listId').equals(listId).filter((x) => x.done && !x.deleted).count()
      if (n && !(await confirmDialog({ title: t('listSettings.resetTypeTitle'), message: t('listSettings.resetTypeMessage', { n }), confirmLabel: t('listSettings.resetTypeConfirm') }))) {
        select.value = entry?.list.listType ?? 'todo' // cancelled: show the real type again
        return
      }
    }
    await lists.setType(listId, value)
  }

  let picking = $state(false)

  type Part = 'tidy' | 'columns' | 'categories' | 'learned' | 'tags' | 'members' | 'trash'
  let open = $state<Part | null>(null)
  const parts = $derived.by(() => {
    if (!entry) return []
    const { list } = entry
    const all: { id: Part; Icon: typeof IconTrash; title: string; count?: number; hide?: boolean }[] = [
      { id: 'columns', Icon: IconLayoutKanban, title: t('columns.title'), hide: !type.board },
      { id: 'categories', Icon: IconLayoutGrid, title: t('categories.title'), count: categoriesOf(list.categories).length, hide: !withSuggestions },
      { id: 'learned', Icon: IconBasket, title: t('listSettings.suggestions'), count: remembered.current.length, hide: !withSuggestions },
      { id: 'tags', Icon: IconTag, title: t('tags.title'), count: list.tags?.length },
      { id: 'tidy', Icon: IconAdjustments, title: t('listSettings.tidy') },
      { id: 'members', Icon: IconUsers, title: t('members.title'), count: shared ? list.memberCount : undefined },
      { id: 'trash', Icon: IconTrash, title: t('trash.title'), count: deleted.current },
    ]
    return all.filter((p) => !p.hide)
  })

  const acct = $derived(accountState())
  const shared = $derived((entry?.list.memberCount ?? 1) > 1)
  let leaveError = $state<string | null>(null)

  /** Leave a shared list: the server's removal row then takes it off all of this account's devices. */
  async function leave() {
    const name = listName(entry)
    const ok = await confirmDialog({ title: t('listSettings.leaveTitle'), message: t('listSettings.leaveMessage', { name }), confirmLabel: t('listSettings.leave'), danger: true })
    if (!ok || acct.kind !== 'signedIn') return
    leaveError = null
    try {
      await account.api.removeMember(listId, acct.me.id)
    } catch (e) {
      leaveError = t(e instanceof ApiError && e.status === 409 ? 'listSettings.leaveLastOwner' : 'members.failed')
      return
    }
    onclose()
    route.go({ listIds: [], taskId: null }, { replace: true })
    await sync.syncNow()
  }

  async function remove() {
    // Deleting a shared list takes it from everyone; ask first (the undo below only helps until the others synced).
    if (shared && !(await confirmDialog({ title: t('listSettings.deleteSharedTitle'), message: t('listSettings.deleteSharedMessage', { name: listName(entry) }), confirmLabel: t('listSettings.delete'), danger: true }))) return
    const name = listName(entry)
    await lists.remove(listId)
    onclose()
    offerUndo(t('undo.listDeleted', { name }), () => lists.restore(listId))
  }
</script>

<Dialog page title={t('listSettings.title')} {onclose} width={440}>
  {#if entry}
    {@const { list, member } = entry}
    {@const owner = member.role === 'owner'}
    {@const Icon = listIcon(list)}
    <div class="form">
      {#if owner}
        <label>
          <span>{t('listSettings.name')}</span>
          <input
            value={list.name}
            autocomplete="off"
            onchange={(e) => {
              const name = e.currentTarget.value.trim()
              if (name) lists.rename(listId, name)
              else e.currentTarget.value = list.name
            }}
          />
        </label>
      {:else}
        <!-- Only the owner renames the list; everyone else can give it their own name. -->
        <label>
          <span>{t('listSettings.ownName')}</span>
          <input value={member.name ?? ''} placeholder={list.name} autocomplete="off" onchange={(e) => lists.setOwnName(listId, e.currentTarget.value.trim())} />
          <small>{t('listSettings.ownNameHint', { name: list.name })}</small>
        </label>
      {/if}

      <!-- Type and list behaviour belong to everyone in the list: editors and owners only. -->
      <fieldset disabled={!canEdit(member)}>
      <button type="button" class="pick" onclick={() => (picking = true)}><Icon size={20} />{t('add.icon')}</button>

      <label>
        <span>{t('listSettings.type')}</span>
        <select value={list.listType} onchange={setType}>
          {#each builtinListTypes as lt (lt.id)}<option value={lt.id}>{text(lt.name)}</option>{/each}
        </select>
        <small>{t('listSettings.typeHint')}</small>
      </label>

      <label class="check">
        <input type="checkbox" checked={list.photos !== false} onchange={(e) => lists.setChoices(listId, { photos: e.currentTarget.checked })} />
        <span>{t('listSettings.photos')}<br /><small>{t('listSettings.photosHint')}</small></span>
      </label>
      </fieldset>

      <ul class="parts">
        {#each parts as { id, Icon, title, count } (id)}
          <li>
            <button type="button" class="wide" onclick={() => (open = id)}>
              <Icon size={20} />
              <span>{title}</span>
              {#if count}<span class="n">{count}</span>{/if}
              <IconChevronRight size={16} />
            </button>
          </li>
        {/each}
      </ul>

      <GroupSelect value={member.groupId} onchange={(id) => lists.setGroup(listId, id)} />

      <label class="check pin">
        <input type="checkbox" checked={member.pinned} onchange={(e) => lists.setPinned(listId, e.currentTarget.checked)} />
        {t('listSettings.pinned')}
      </label>
      <label class="check">
        <input type="checkbox" checked={member.archived} onchange={(e) => lists.archive(listId, e.currentTarget.checked)} />
        {t('listSettings.archived')}
      </label>
      {#if acct.kind === 'signedIn' && shared}
        <label class="check">
          <input type="checkbox" checked={member.notify !== false} onchange={(e) => lists.setNotify(listId, e.currentTarget.checked)} />
          <span>{t('listSettings.notify')}<br /><small>{t('listSettings.notifyHint')}</small></span>
        </label>
      {/if}

      {#if acct.kind === 'signedIn' && shared}
        <button class="del soft" onclick={leave}>{t('listSettings.leave')}</button>
        {#if leaveError}<p class="err" role="alert">{leaveError}</p>{/if}
      {/if}
      {#if owner}<button class="del" onclick={remove}>{t('listSettings.delete')}</button>{/if}
    </div>
  {/if}
</Dialog>
{#if open && entry}
  {@const { list, member } = entry}
  <Dialog page title={parts.find((p) => p.id === open)?.title ?? ''} onclose={() => (open = null)} width={440}>
    {#if open === 'members'}
      <MembersSection {listId} listName={listName(entry)} isOwner={member.role === 'owner'} memberCount={list.memberCount} />
    {:else}
      <fieldset disabled={!canEdit(member)}>
        {#if open === 'columns'}
          <ColumnsSection {list} />
        {:else if open === 'categories'}
          <CategoriesSection {list} />
        {:else if open === 'learned'}
          <LearnedItems {listId} type={typeOf(list)} items={remembered.current} />
        {:else if open === 'tags'}
          <TagsSection {listId} tags={list.tags ?? []} />
        {:else if open === 'trash'}
          <DeletedTasks {listId} />
        {:else}
          <div class="form">
            <TidyFields {type} choices={list} onchange={(c) => lists.setChoices(listId, c)} />
          </div>
        {/if}
      </fieldset>
    {/if}
  </Dialog>
{/if}
{#if picking && entry}
  <IconPicker
    auto={typeIconName(entry.list.listType)}
    selected={entry.list.icon}
    forList
    onpick={(icon) => {
      lists.setIcon(listId, icon)
      picking = false
    }}
    onclose={() => (picking = false)}
  />
{/if}

<style>
  /* Only narrow screens show pinned lists (Sidebar.svelte). */
  @media (min-width: 900px) {
    .form .check.pin {
      display: none;
    }
  }
  .form {
    display: grid;
    gap: 14px;
  }
  .form :global(label) {
    display: grid;
    gap: 5px;
    font-size: 13px;
    color: var(--muted);
  }
  .form input:not([type='checkbox']),
  .form :global(select) {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--tile);
    font: inherit;
    font-size: 15px;
    color: var(--ink);
  }
  .form :global(small) {
    font-size: 12px;
  }
  .form .check {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    color: var(--ink);
  }
  .check input {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  fieldset {
    display: contents; /* only here to disable everything inside */
  }
  .pick {
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--tile);
    font: inherit;
    font-size: 15px;
    color: var(--ink);
    cursor: pointer;
  }
  .pick:disabled {
    opacity: 0.6;
    cursor: default;
  }
  .parts {
    margin: 0;
    padding: 0;
    overflow: hidden;
    border-radius: 12px;
    background: var(--tile);
    list-style: none;
  }
  .parts li + li {
    border-top: 1px solid var(--line);
  }
  .parts button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 46px;
    padding: 0 12px;
    border: 0;
    background: none;
    font: inherit;
    font-size: 15px;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    .parts button:hover {
      background: var(--hover);
    }
  }
  .parts span:first-of-type {
    flex: 1;
  }
  .parts :global(svg),
  .n {
    flex: none;
    color: var(--muted);
  }
  .err {
    margin: 0;
    color: var(--danger);
    font-size: 13px;
  }
  .del.soft {
    background: none;
    border: 1px solid var(--danger);
    color: var(--danger);
  }
  .del {
    margin-top: 6px;
    padding: 10px 16px;
    border: 0;
    border-radius: 10px;
    background: var(--danger);
    color: var(--on-accent);
    font-weight: 600;
    cursor: pointer;
  }
</style>
