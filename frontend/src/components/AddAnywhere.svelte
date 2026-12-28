<script lang="ts">
  // The add dialog with a choice of the list, for places that belong to no list: the share window and the calendar.
  import { untrack } from 'svelte'
  import { lists } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { canEdit, listName, type ListEntry } from '../lists/listStore'
  import AddDialog from './AddDialog.svelte'

  interface Props {
    initial: { title: string; note: string; link?: string; dueDate?: string }
    /** The list to start with, instead of the last one chosen here. */
    list?: string
    onadded?: () => void
    onclose: () => void
  }
  let { initial, list, onadded, onclose }: Props = $props()

  const LAST_LIST = 'listhaven.shareList'
  let chosen = $state(untrack(() => list) ?? localStorage.getItem(LAST_LIST))
  const entries = live(() => 0, () => lists.all(), [] as ListEntry[])
  const targets = $derived(entries.current.filter((e) => !e.member.archived && canEdit(e.member)))
  const listId = $derived((targets.find((e) => e.list.id === chosen) ?? targets[0])?.list.id)

  function choose(id: string) {
    chosen = id
    localStorage.setItem(LAST_LIST, id)
  }
</script>

{#if listId}
  <AddDialog {listId} {initial} {onadded} {onclose}>
    <label>
      <span>{t('share.list')}</span>
      <select value={listId} onchange={(e) => choose(e.currentTarget.value)}>
        {#each targets as e (e.list.id)}<option value={e.list.id}>{listName(e)}</option>{/each}
      </select>
    </label>
  </AddDialog>
{/if}

<style>
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  label span {
    font-size: 12px;
    color: var(--muted);
  }
  select {
    height: 44px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
  }
</style>
