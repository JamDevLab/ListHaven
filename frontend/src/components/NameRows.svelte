<script lang="ts">
  // Rows of names in the list settings (columns of a board, categories of a shopping list): rename, sort, delete, add.
  import { IconArrowDown, IconArrowUp, IconPlus, IconX } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { glide, unfold } from './motion'

  interface Row {
    id: string
    label: string
    /** Can only be renamed. */
    fixed?: boolean
  }
  interface Props {
    hint: string
    rows: Row[]
    words: { name: string; new: string; add: string; delete: (name: string) => string }
    canAdd?: boolean
    canDelete?: boolean
    onrename: (id: string, name: string) => void
    /** Swap row `i` with the one before or after it. */
    onmove: (i: number, by: -1 | 1) => void
    ondelete: (row: Row) => void
    onadd: (name: string) => void
  }
  let { hint, rows, words, canAdd = true, canDelete = true, onrename, onmove, ondelete, onadd }: Props = $props()

  let name = $state('')

  function add() {
    const value = name.trim()
    if (!value) return
    name = ''
    onadd(value)
  }

  function rename(row: Row, input: HTMLInputElement) {
    const value = input.value.trim()
    if (value) onrename(row.id, value)
    else input.value = row.label
  }
</script>

<section>
  <small>{hint}</small>
  <ol>
    {#each rows as row, i (row.id)}
      <li animate:glide transition:unfold>
        <input aria-label={words.name} value={row.label} maxlength="40" autocomplete="off" onchange={(e) => rename(row, e.currentTarget)} />
        {#if !row.fixed}
          <button type="button" aria-label={t('listSettings.moveUp', { name: row.label })} disabled={i === 0} onclick={() => onmove(i, -1)}><IconArrowUp size={16} /></button>
          <button type="button" aria-label={t('listSettings.moveDown', { name: row.label })} disabled={!rows[i + 1] || rows[i + 1].fixed} onclick={() => onmove(i, 1)}><IconArrowDown size={16} /></button>
          <button type="button" aria-label={words.delete(row.label)} disabled={!canDelete} onclick={() => ondelete(row)}><IconX size={16} /></button>
        {/if}
      </li>
    {/each}
  </ol>
  {#if canAdd}
    <form onsubmit={(e) => (e.preventDefault(), add())}>
      <input aria-label={words.new} placeholder={words.new} maxlength="40" autocomplete="off" bind:value={name} />
      <button aria-label={words.add} disabled={!name.trim()}><IconPlus size={18} /></button>
    </form>
  {/if}
</section>

<style>
  section,
  ol {
    display: grid;
    gap: 6px;
  }
  small {
    font-size: 12px;
    color: var(--muted);
  }
  ol {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li,
  form {
    display: flex;
    align-items: center;
    padding: 2px 4px 2px 8px;
    border-radius: 10px;
    background: var(--tile);
  }
  input {
    flex: 1;
    min-width: 0;
    height: 36px;
    padding: 0 8px;
    border: 0;
    border-radius: 8px;
    background: none;
    font: inherit;
    font-size: 15px;
    color: var(--ink);
  }
  button {
    flex: none;
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover:enabled {
      background: var(--hover);
      color: var(--ink);
    }
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
