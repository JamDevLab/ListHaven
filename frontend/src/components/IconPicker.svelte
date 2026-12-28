<script lang="ts">
  // Icon dialog: search + icons in groups. `onpick(undefined)` resets to the automatic icon.
  import { RENAMED } from '../icons/food'
  import { findIcons } from '../icons/iconFor'
  import { ICON_GROUPS, ICONS } from '../icons/icons'
  import { optionText } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { shopping } from '../listtypes/builtin'
  import Dialog from './Dialog.svelte'

  let {
    auto,
    selected,
    forList = false,
    onpick,
    onclose,
  }: { auto: string; selected?: string; /** General icons come first. */ forList?: boolean; onpick: (name: string | undefined) => void; onclose: () => void } = $props()

  let query = $state('')
  const groups = $derived((forList ? [ICON_GROUPS.at(-1)!, ...ICON_GROUPS.slice(0, -1)] : ICON_GROUPS).map((g) => ({ ...g, names: findIcons(g.names, query) })).filter((g) => g.names.length))
  const categoryField = shopping.fields.find((f) => f.key === 'category')
  // On a touch screen the keyboard would cover the icons.
  const typing = matchMedia('(pointer: fine)').matches
</script>

<Dialog page title={t('dialog.iconTitle')} {onclose} width={440}>
  <input type="search" class="search" aria-label={t('dialog.iconSearch')} placeholder={t('dialog.iconSearch')} bind:value={query} data-autofocus={typing || undefined} />
  {#each groups as { id, category, names } (id)}
    <h3>{category ? optionText(categoryField, category) : t(id === 'meals' ? 'dialog.iconMeals' : 'dialog.iconGeneral')}</h3>
    <div class="grid">
      {#each names as name (name)}
        {@const Icon = ICONS[name]}
        <button
          type="button"
          class={['cell', name === auto && 'auto']}
          aria-pressed={name === (RENAMED[selected ?? ''] ?? selected ?? auto)}
          title={name === auto ? `${name} (${t('dialog.iconAuto')})` : name}
          aria-label={name}
          onclick={() => onpick(name)}
        >
          <Icon size={26} />
        </button>
      {/each}
    </div>
  {/each}
  {#snippet footer()}
    <button type="button" class="reset" disabled={selected === undefined} onclick={() => onpick(undefined)}>{t('dialog.iconReset')}</button>
  {/snippet}
</Dialog>

<style>
  .search {
    width: 100%;
    height: 38px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  .grid {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(48px, 1fr));
    gap: 6px;
  }
  h3 {
    margin: 16px 0 6px;
    font: inherit;
    font-size: 13px;
    color: var(--muted);
  }
  .cell {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    border: 1px solid transparent;
    border-radius: 10px;
    background: var(--tile);
    color: var(--ink);
    cursor: pointer;
  }
  .cell.auto {
    border: 1px dashed var(--muted);
  }
  .cell[aria-pressed='true'] {
    background: color-mix(in srgb, var(--accent) 18%, var(--tile)); /* a coloured icon has to stay visible on it */
    border: 2px solid var(--accent);
  }
  .reset {
    border: 0;
    background: none;
    color: var(--accent);
    cursor: pointer;
    padding: 6px 0;
  }
  .reset:disabled {
    color: var(--muted);
    cursor: default;
  }
</style>
