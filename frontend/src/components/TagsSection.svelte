<script lang="ts">
  // List settings → Tags: create, rename, recolour and delete the tags of one list.
  import { IconPlus, IconX } from '../icons/ui'
  import { lists } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import { t } from '../i18n/i18n'
  import { addTag, TAG_COLORS, type Tag } from '../lists/tags'
  import { unfold } from './motion'

  let { listId, tags }: { listId: string; tags: Tag[] } = $props()

  let name = $state('')
  /** The tag whose colours are open. */
  let coloring = $state<string | null>(null)

  // shortcut: the tags are synced as one value, so of two devices that change them offline the later one wins; give each tag its own row if that happens.
  const change = (id: string, changes: Partial<Tag>) => lists.changeTags(listId, (now) => now.map((x) => (x.id === id ? { ...x, ...changes } : x)))

  async function add() {
    const title = name.trim()
    if (!title || tags.some((x) => x.name.toLowerCase() === title.toLowerCase())) return
    name = ''
    await lists.changeTags(listId, (now) => addTag(now, title))
  }

  function rename(tag: Tag, input: HTMLInputElement) {
    const title = input.value.trim()
    if (title) change(tag.id, { name: title })
    else input.value = tag.name
  }

  async function remove(tag: Tag) {
    const ok = await confirmDialog({ title: t('tags.deleteTitle', { name: tag.name }), message: t('tags.deleteMessage'), confirmLabel: t('tags.delete'), danger: true })
    if (ok) await lists.changeTags(listId, (now) => now.filter((x) => x.id !== tag.id))
  }
</script>

<section>
  <small>{t('tags.hint')}</small>
  {#if tags.length}
    <ul>
      {#each tags as tag (tag.id)}
        <li transition:unfold>
          <div class="row">
            <button type="button" class="swatch" data-color={tag.color} aria-label={t('tags.color', { name: tag.name })} aria-expanded={coloring === tag.id} onclick={() => (coloring = coloring === tag.id ? null : tag.id)}></button>
            <input aria-label={t('tags.name')} value={tag.name} maxlength="40" autocomplete="off" onchange={(e) => rename(tag, e.currentTarget)} />
            <button type="button" class="icon" aria-label={t('tags.deleteTag', { name: tag.name })} onclick={() => remove(tag)}><IconX size={16} /></button>
          </div>
          {#if coloring === tag.id}
            <div class="colors" transition:unfold role="group" aria-label={t('tags.color', { name: tag.name })}>
              {#each TAG_COLORS as color (color)}
                <button type="button" class="swatch" data-color={color} aria-label={t(`tags.${color}`)} title={t(`tags.${color}`)} aria-pressed={tag.color === color} onclick={() => ((coloring = null), change(tag.id, { color }))}></button>
              {/each}
            </div>
          {/if}
        </li>
      {/each}
    </ul>
  {/if}
  <form class="row" onsubmit={(e) => (e.preventDefault(), add())}>
    <input aria-label={t('tags.new')} placeholder={t('tags.new')} maxlength="40" autocomplete="off" bind:value={name} />
    <button class="icon" aria-label={t('tags.add')} disabled={!name.trim()}><IconPlus size={18} /></button>
  </form>
</section>

<style>
  section,
  ul {
    display: grid;
    gap: 6px;
  }
  small {
    font-size: 12px;
    color: var(--muted);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  li,
  form {
    border-radius: 10px;
    background: var(--tile);
  }
  .row {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 2px 4px 2px 8px;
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
    border: 0;
    cursor: pointer;
  }
  .swatch {
    flex: none;
    width: 28px;
    height: 28px;
    padding: 0;
    border: 6px solid var(--tile);
    border-radius: 50%;
    background: var(--tag);
  }
  .swatch[aria-pressed='true'] {
    outline: 2px solid var(--tag);
    outline-offset: -3px;
  }
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    padding: 2px 8px 8px;
  }
  .icon {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    padding: 0;
    border-radius: 50%;
    background: none;
    color: var(--muted);
  }
  @media (hover: hover) {
    .icon:hover:enabled {
      background: var(--hover);
      color: var(--ink);
    }
  }
  .icon:disabled {
    opacity: 0.4;
    cursor: default;
  }
</style>
