<script lang="ts">
  // Asks for name, type and settings of a new list.
  import { db, tasks, text } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { LOCAL_USER } from '../db/db'
  import { t } from '../i18n/i18n'
  import { IconChevronDown, IconChevronRight, IconChevronUp } from '../icons/ui'
  import { writePlan } from '../import/plan'
  import { isTaken, parseEntries, type Pasted } from '../import/text'
  import type { ListChoices } from '../lists/listStore'
  import { listIcon, typeIcon, typeIconName } from '../lists/typeIcons'
  import { builtinListTypes } from '../listtypes/builtin'
  import { settings } from '../settings/settings.svelte'
  import { quantityFromTitle } from '../settings/userSettings'
  import Dialog from './Dialog.svelte'
  import GroupSelect from './GroupSelect.svelte'
  import IconPicker from './IconPicker.svelte'
  import PasteDialog from './PasteDialog.svelte'
  import TidyFields from './TidyFields.svelte'
  import { unfold } from './motion'

  let { onclose, oncreated }: { onclose: () => void; oncreated: (listId: string) => void } = $props()

  const types = $derived(builtinListTypes.filter((lt) => !settings.hiddenListTypes.includes(lt.id)))
  let name = $state('')
  let picked = $state<string>()
  let icon = $state<string>()
  let choices = $state<Omit<ListChoices, 'icon'>>({ addToTop: true, deleteDoneAfterWeeks: null })
  let groupId = $state<string | null>(null)
  let pinned = $state(false)
  let more = $state(false)
  let pasting = $state(false)
  let pasted = $state<Pasted>({ text: '', choice: {} })
  let picking = $state(false)
  const type = $derived(types.find((lt) => lt.id === picked) ?? types[0])
  const Icon = $derived(listIcon({ listType: type.id, icon: icon }))
  const quantities = live(() => 0, () => quantityFromTitle(db), true)
  const units = $derived(quantities.current ? type.fields.find((f) => f.key === 'unit')?.options : undefined)
  const kind = $derived(type.fields.find((f) => f.key === 'kind'))
  const entries = $derived(parseEntries(pasted.text, units, kind).filter((line) => isTaken(line, pasted.choice)))
  let creating = false

  async function create(e: SubmitEvent) {
    e.preventDefault()
    if (creating) return // a double click makes one list
    creating = true
    const { resetEvery, ...rest } = choices
    const resets = type.reset && type.reset !== 'manual' // it may have been set for a type picked before
    const plan = { lists: [{ name: name.trim() || text(type.name), tasks: entries }] }
    const [listId] = await writePlan(db, plan, LOCAL_USER, { listType: type.id, ...rest, ...(resets && resetEvery && { resetEvery }), ...(icon && { icon }) }, { groupId, pinned })
    await tasks.remindDue()
    onclose()
    oncreated(listId)
  }
</script>

<Dialog page title={t('shell.newList')} {onclose} width={440}>
  <form id="new-list" onsubmit={create}>
    <div class="name">
      <label for="new-list-name">{t('listSettings.name')}</label>
      <div>
        <button type="button" class="icon" aria-label={t('add.icon')} title={t('add.icon')} onclick={() => (picking = true)}><Icon size={22} /></button>
        <!-- Left empty, the list is called like its type, as the placeholder shows. -->
        <input id="new-list-name" bind:value={name} placeholder={text(type.name)} autocomplete="off" enterkeyhint="done" data-autofocus />
      </div>
    </div>
    <fieldset>
      <legend>{t('listSettings.type')}</legend>
      <div class="types">
        {#each types as lt (lt.id)}
          {@const Icon = typeIcon(lt.id)}
          <label class="type">
            <input type="radio" name="type" value={lt.id} checked={lt.id === type.id} onchange={() => (picked = lt.id)} />
            <Icon size={20} />{text(lt.name)}
          </label>
        {/each}
      </div>
    </fieldset>
    <button type="button" class="more" aria-haspopup="dialog" onclick={() => (pasting = true)}>
      {entries.length ? t('newList.entries', { n: entries.length }) : t('newList.paste')}
      <IconChevronRight size={16} />
    </button>
    <button type="button" class="more" aria-expanded={more} onclick={() => (more = !more)}>
      {t('newList.more')}
      {#if more}<IconChevronUp size={16} />{:else}<IconChevronDown size={16} />{/if}
    </button>
    {#if more}
      <div class="settings" transition:unfold>
        <GroupSelect value={groupId} onchange={(id) => (groupId = id)} />
        <TidyFields {type} {choices} onchange={(change) => Object.assign(choices, change)} />
        <!-- Only narrow screens show pinned lists (Shell.svelte). -->
        <label class="pin"><input type="checkbox" bind:checked={pinned} />{t('listSettings.pinned')}</label>
      </div>
    {/if}
  </form>
  {#snippet footer()}
    <div class="buttons">
      <button type="button" class="secondary" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="submit" form="new-list" class="primary">{t('newList.create')}</button>
    </div>
  {/snippet}
</Dialog>
{#if pasting}
  <PasteDialog
    value={pasted}
    {units}
    {kind}
    action={t('newList.take')}
    onsave={(value) => {
      pasted = value
      pasting = false
    }}
    onclose={() => (pasting = false)}
  />
{/if}
{#if picking}
  <IconPicker
    auto={typeIconName(type.id)}
    selected={icon}
    forList
    onpick={(name) => {
      icon = name
      picking = false
    }}
    onclose={() => (picking = false)}
  />
{/if}

<style>
  form {
    display: grid;
    gap: 16px;
  }
  .name {
    display: grid;
    gap: 6px;
  }
  .name > label,
  legend {
    padding: 0;
    font-size: 13px;
    color: var(--muted);
  }
  .name div {
    display: flex;
    gap: 8px;
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 46px;
    padding: 0;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    cursor: pointer;
  }
  @media (hover: hover) {
    .icon:hover {
      background: var(--hover);
    }
  }
  .more {
    justify-self: start;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--accent);
    cursor: pointer;
  }
  .settings {
    display: grid;
    gap: 14px;
  }
  .settings :global(label) {
    display: grid;
    gap: 5px;
    font-size: 13px;
    color: var(--muted);
  }
  .settings :global(select) {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    font-size: 15px;
    color: var(--ink);
  }
  .settings .pin {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 15px;
    color: var(--ink);
  }
  .pin input {
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  @media (min-width: 900px) {
    .settings .pin {
      display: none;
    }
  }
  .name input {
    flex: 1;
    min-width: 0;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
    font-size: 16px;
  }
  fieldset {
    min-width: 0;
    margin: 0;
    padding: 0;
    border: 0;
  }
  .types {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 8px;
    margin-top: 6px;
  }
  .type {
    position: relative;
    display: flex;
    align-items: center;
    gap: 9px;
    min-height: 44px;
    padding: 6px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    font-size: 14px;
    cursor: pointer;
    transition: border-color 0.2s, box-shadow 0.2s, background-color 0.2s;
  }
  .type:active {
    background: var(--hover);
  }
  .type :global(svg) {
    flex: none;
    transition: color 0.2s;
    color: var(--muted);
  }
  @media (hover: hover) {
    .type:hover {
      background: var(--hover);
    }
  }
  /* The whole tile is the radio button; it stays reachable with the arrow keys. */
  .type input {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    opacity: 0;
    cursor: pointer;
  }
  .type:has(:checked) {
    border-color: var(--accent);
    box-shadow: inset 0 0 0 1px var(--accent);
    font-weight: 600;
  }
  .type:has(:checked) :global(svg) {
    color: var(--accent);
  }
  .type:has(:focus-visible) {
    outline: 2px solid var(--accent);
    outline-offset: 2px;
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  button {
    padding: 9px 16px;
    border: 0;
    border-radius: 10px;
    font-weight: 600;
    cursor: pointer;
  }
  .secondary {
    background: var(--tile);
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
