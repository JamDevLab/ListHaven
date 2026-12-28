<script lang="ts">
  // One field of a list type; the value lives in task.attrs[field.key].
  import { IconExternalLink, IconMinus, IconPlus } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { optionText, text } from '../app/app.svelte'
  import { parseAmount } from '../listtypes/quantity'
  import { webUrl } from '../tasks/link'
  import type { FieldDef } from '../listtypes/listTypes'

  let { field, value, onchange, canOpen = false }: { field: FieldDef; value: unknown; onchange: (value: unknown) => void; /** Offer to open a link. */ canOpen?: boolean } = $props()

  const label = $derived(text(field.label))
  const str = $derived(value === undefined || value === null ? '' : String(value))

  const num = $derived(typeof value === 'number' ? value : 0)
  const step = (d: number) => onchange(Math.max(0, Math.round((num + d) * 100) / 100))

  function parseNumber(raw: string): number | undefined {
    return parseAmount(raw)
  }
</script>

{#if field.kind === 'choice' && (field.options?.length ?? 0) <= 8}
  <fieldset>
    <legend>{label}</legend>
    <div class="chips">
      {#each field.options ?? [] as option (option)}
        <button type="button" class="chip" aria-pressed={value === option} onclick={() => onchange(value === option ? undefined : option)}>
          {optionText(field, option)}
        </button>
      {/each}
    </div>
  </fieldset>
{:else}
  <label>
    <span>{label}</span>
    {#if field.kind === 'choice'}
      <select value={str} onchange={(e) => onchange(e.currentTarget.value || undefined)}>
        <option value="">{t('listSettings.noGroup')}</option>
        {#each field.options ?? [] as option (option)}<option value={option}>{optionText(field, option)}</option>{/each}
      </select>
    {:else if field.kind === 'number'}
      <span class="stepper">
        <button type="button" aria-label={t('field.decrease')} disabled={num <= 0} onclick={(e) => (e.preventDefault(), step(-1))}><IconMinus size={16} /></button>
        <input type="text" inputmode="decimal" value={str} onchange={(e) => onchange(parseNumber(e.currentTarget.value))} />
        <button type="button" aria-label={t('field.increase')} onclick={(e) => (e.preventDefault(), step(1))}><IconPlus size={16} /></button>
      </span>
    {:else if field.kind === 'date'}
      <input type="date" value={str} onchange={(e) => onchange(e.currentTarget.value || undefined)} />
    {:else if field.kind === 'link'}
      <span class="stepper link">
        <!-- Not type="url": that refuses "example.org", which opens fine. -->
        <input type="text" inputmode="url" autocapitalize="none" autocomplete="off" placeholder={t('field.addLink')} value={str} onchange={(e) => onchange(e.currentTarget.value.trim() || undefined)} />
        {#if canOpen && webUrl(value)}<a href={webUrl(value)} target="_blank" rel="noopener noreferrer" aria-label={t('field.openLink')} title={t('field.openLink')}><IconExternalLink size={18} /></a>{/if}
      </span>
    {:else}
      <input type="text" value={str} onchange={(e) => onchange(e.currentTarget.value.trim() || undefined)} />
    {/if}
  </label>
{/if}

<style>
  label,
  fieldset {
    display: flex;
    flex-direction: column;
    gap: 4px;
    margin: 0;
    padding: 0;
    border: 0;
    min-width: 0;
  }
  span,
  legend {
    padding: 0;
    font-size: 12px;
    color: var(--muted);
  }
  input,
  select {
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  .stepper {
    display: flex;
    gap: 6px;
  }
  .stepper input {
    flex: 1;
    min-width: 0;
    text-align: center;
  }
  .link input {
    text-align: start;
  }
  .link a,
  .stepper button {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  .stepper button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .stepper button:focus-visible {
    outline: 2px solid var(--accent);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
    margin-top: 4px;
  }
  .chip {
    height: 30px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  .chip[aria-pressed='true'] {
    background: var(--accent);
    border-color: var(--accent);
    color: var(--on-accent);
  }
</style>
