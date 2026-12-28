<script lang="ts">
  // The entries of a new list as text, one per line.
  import { t } from '../i18n/i18n'
  import { parseLines } from '../import/text'
  import Dialog from './Dialog.svelte'

  let { value, onsave, onclose }: { value: string; onsave: (text: string) => void; onclose: () => void } = $props()

  let draft = $derived(value)
  const count = $derived(parseLines(draft).length)
</script>

<Dialog float title={t('newList.paste')} {onclose} width={440} unsaved={() => draft !== value}>
  <label>
    <span>{t('newList.entries', { n: count })}</span>
    <textarea rows="10" bind:value={draft} aria-label={t('newList.paste')} aria-describedby="paste-hint" data-autofocus></textarea>
  </label>
  <p id="paste-hint">{t('newList.entriesHint')}</p>
  {#snippet footer()}
    <div class="buttons">
      <button type="button" class="secondary" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="button" class="primary" onclick={() => onsave(draft)}>{t('newList.take')}</button>
    </div>
  {/snippet}
</Dialog>

<style>
  label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: var(--muted);
  }
  p {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  textarea {
    width: 100%;
    max-height: 45dvh;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    font: inherit;
    font-size: 16px;
    color: var(--ink);
    resize: none;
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
