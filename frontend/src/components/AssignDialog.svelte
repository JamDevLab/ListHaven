<script lang="ts">
  // "Assigned to": one tap on a member chooses them.
  import { IconUser } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { membersOf } from '../lists/memberNames.svelte'
  import Avatar from './Avatar.svelte'
  import Dialog from './Dialog.svelte'

  let { listId, value, onpick, onclose }: { listId: string; value?: string; onpick: (userId?: string) => void; onclose: () => void } = $props()

  const byList = membersOf(() => [listId])
  const members = $derived(byList.current.get(listId) ?? [])

  function assign(who?: string) {
    onpick(who)
    onclose() // last: with it the props go
  }
</script>

<Dialog title={t('assign.title')} {onclose} width={360} float>
  {#each members as m (m.userId)}
    <button class="wide" aria-pressed={value === m.userId} onclick={() => assign(m.userId)}><Avatar person={m} size={28} /><span>{m.displayName}</span></button>
  {/each}
  <button class="wide" aria-pressed={!value} onclick={() => assign()}><span class="none"><IconUser size={18} /></span><span>{t('assign.nobody')}</span></button>
</Dialog>

<style>
  button {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
    min-height: 44px;
    padding: 8px;
    border: 0;
    border-radius: 8px;
    background: none;
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--hover);
    }
  }
  button[aria-pressed='true'] {
    background: var(--tile);
    font-weight: 600;
  }
  .none {
    display: grid;
    place-items: center;
    width: 28px;
    color: var(--muted);
  }
</style>
