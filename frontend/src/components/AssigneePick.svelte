<script lang="ts">
  // Who does the task: one of the members of a shared list. They are reminded instead of whoever wrote it.
  import type { Member } from '../account/api'
  import { IconUser } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { memberIn, nameIn } from '../lists/memberNames.svelte'
  import AssignDialog from './AssignDialog.svelte'
  import Avatar from './Avatar.svelte'

  let { members, listId, value, onchange }: { members: Member[]; listId: string; value?: string; onchange: (userId: string | undefined) => void } = $props()

  let open = $state(false)
  const name = $derived(value && (nameIn(members, value) ?? t('assign.unknown')))
</script>

<div class="line tapline">
  {#if value}<Avatar person={memberIn(members, value)} />{:else}<IconUser size={22} />{/if}
  <button type="button" class={['tap', { empty: !name }]} aria-label={name ? `${t('assign.title')}: ${name}` : undefined} onclick={() => (open = true)}>{name || t('assign.add')}</button>
</div>
{#if open}<AssignDialog {listId} {value} onpick={onchange} onclose={() => (open = false)} />{/if}

<style>
  .line {
    display: flex;
    align-items: center;
    gap: 14px;
    margin: 0 -8px;
    padding: 0 8px;
    border-radius: 12px;
    color: var(--muted);
  }
  .line > :global(svg) {
    flex: none;
  }
  button {
    flex: 1;
    min-width: 0;
    min-height: 44px;
    padding: 0;
    border: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 15px;
    text-align: left;
    cursor: pointer;
  }
  .empty {
    color: var(--muted);
  }
  button:disabled {
    cursor: default;
  }
</style>
