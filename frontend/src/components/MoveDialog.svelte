<script lang="ts">
  // "Move to …": one tap on a list moves the given tasks there.
  import { lists } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { moveTasks } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { canEdit, listName, type ListEntry } from '../lists/listStore'
  import { listIcon } from '../lists/typeIcons'
  import Dialog from './Dialog.svelte'

  interface Props {
    taskIds: string[]
    /** The list the tasks are in now. */
    from: string
    onclose: () => void
    onmoved: () => void
  }
  let { taskIds, from, onclose, onmoved }: Props = $props()

  const entries = live(() => 0, () => lists.all(), null as ListEntry[] | null)
  const targets = $derived(entries.current?.filter((e) => e.list.id !== from && !e.member.archived && canEdit(e.member)))

  async function move(entry: ListEntry) {
    await moveTasks(taskIds, entry.list.id, listName(entry))
    onmoved()
  }
</script>

<Dialog title={t('move.title', { n: taskIds.length })} {onclose} width={400} float>
  <ul>
    {#each targets as e (e.list.id)}
      {@const Icon = listIcon(e.list)}
      <li><button class="wide" onclick={() => move(e)}><Icon size={18} /><span>{listName(e)}</span></button></li>
    {/each}
  </ul>
  {#if targets?.length === 0}<p>{t('move.noList')}</p>{/if}
</Dialog>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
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
  button :global(svg) {
    flex: none;
    color: var(--muted);
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  p {
    color: var(--muted);
  }
</style>
