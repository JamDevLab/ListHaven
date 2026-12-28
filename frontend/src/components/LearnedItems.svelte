<script lang="ts">
  // List settings → Remembered items: what a shopping list has learned about each item, to search, correct and forget.
  import { IconX } from '../icons/ui'
  import { optionText, quantityText, suggestions } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import { t } from '../i18n/i18n'
  import { itemIcon } from '../icons/icons'
  import type { ListType } from '../listtypes/listTypes'
  import type { Suggestion } from '../listtypes/suggestions'
  import SuggestionDialog from './SuggestionDialog.svelte'

  let { listId, type, items }: { listId: string; type: ListType; items: Suggestion[] } = $props()

  let query = $state('')
  let editing = $state<Suggestion | null>(null)
  const category = $derived(type.fields.find((f) => f.key === type.groupBy))
  const about = (s: Suggestion) => [s.category && optionText(category, s.category), quantityText({ quantity: s.quantity, unit: s.unit })].filter(Boolean).join(' · ')
  const shown = $derived.by(() => {
    const q = query.trim().toLowerCase()
    return items.filter((s) => `${s.name} ${about(s)}`.toLowerCase().includes(q)).sort((a, b) => a.name.localeCompare(b.name))
  })

  async function forgetAll() {
    const ok = await confirmDialog({ title: t('listSettings.forgetAllTitle'), message: t('listSettings.forgetAllMessage'), confirmLabel: t('listSettings.forgetAll'), danger: true })
    if (ok) await suggestions.forgetAll(listId)
  }
</script>

<small>{t('listSettings.suggestionsHint')}</small>
{#if items.length}
  <input type="search" aria-label={t('listSettings.searchSuggestions')} placeholder={t('listSettings.searchSuggestions')} bind:value={query} />
  <ul>
    {#each shown as s (s.id)}
      {@const Icon = itemIcon({ title: s.name, icon: s.icon })}
      <li>
        <button type="button" class="edit wide" aria-label={t('suggestion.edit', { name: s.name })} onclick={() => (editing = s)}>
          <Icon size={22} />
          <span class="text"><span>{s.name}</span>{#if about(s)}<small>{about(s)}</small>{/if}</span>
        </button>
        <button type="button" class="x" aria-label={t('listSettings.forget', { name: s.name })} onclick={() => suggestions.forget(s.id)}><IconX size={16} /></button>
      </li>
    {:else}
      <li class="none" role="status">{t('listSettings.searchNone')}</li>
    {/each}
  </ul>
  <button type="button" class="all" onclick={forgetAll}>{t('listSettings.forgetAll')}</button>
{:else}
  <small>{t('listSettings.noSuggestions')}</small>
{/if}
{#if editing}<SuggestionDialog suggestion={editing} {type} onclose={() => (editing = null)} />{/if}

<style>
  small {
    font-size: 12px;
    color: var(--muted);
  }
  input {
    width: 100%;
    height: 40px;
    margin: 10px 0;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    font: inherit;
    font-size: 15px;
    color: var(--ink);
  }
  ul {
    display: grid;
    gap: 4px;
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li {
    display: flex;
    align-items: center;
    padding-right: 4px;
    border-radius: 10px;
    background: var(--tile);
  }
  .none {
    padding: 12px;
    color: var(--muted);
  }
  button {
    border: 0;
    background: none;
    font: inherit;
    color: inherit;
    cursor: pointer;
  }
  button:disabled {
    cursor: default;
  }
  .edit {
    flex: 1;
    min-width: 0;
    display: flex;
    align-items: center;
    gap: 12px;
    min-height: 48px;
    padding: 6px 4px 6px 12px;
    font-size: 15px;
    text-align: left;
  }
  .edit :global(svg) {
    flex: none;
  }
  .text {
    display: grid;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .x {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    color: var(--muted);
  }
  @media (hover: hover) {
    .x:hover:enabled {
      background: var(--hover);
      color: var(--ink);
    }
  }
  .all {
    margin-top: 12px;
    padding: 8px 14px;
    border: 1px solid var(--danger);
    border-radius: 10px;
    color: var(--danger);
    font-size: 14px;
  }
</style>
