<script lang="ts">
  // Developer view: the stored data of a task, to read, copy and change.
  import { untrack } from 'svelte'
  import { mayEditJson } from '../account/account.svelte'
  import { tasks } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { EDITABLE_FIELDS, readTaskJson } from '../tasks/taskJson'
  import type { Task } from '../tasks/task'
  import Dialog from './Dialog.svelte'
  import { unfold } from './motion'

  let { task, readOnly, onclose }: { task: Task; readOnly: boolean; onclose: () => void } = $props()

  // The task as it was opened: a change that arrives by sync meanwhile is not taken for an edit.
  const opened = untrack(() => $state.snapshot(task) as Task)
  let raw = $state(JSON.stringify(opened, null, 2))
  let error = $state('')

  async function save() {
    const result = readTaskJson(raw, opened)
    if ('error' in result) {
      error = t(`developer.error${result.error}`, 'reason' in result ? { reason: result.reason } : { field: result.field })
      return
    }
    if (Object.keys(result.changes).length) await tasks.update(opened.id, result.changes)
    onclose()
  }
</script>

<Dialog page title={t('developer.json')} {onclose} width={560}>
  <textarea rows="18" spellcheck="false" autocapitalize="off" autocomplete="off" aria-label={t('developer.json')} readonly={readOnly} bind:value={raw} oninput={() => (error = '')}></textarea>
  {#if error}<p class="err" role="alert" transition:unfold>{error}</p>{/if}
  {#if !readOnly}<p class="hint">{t('developer.jsonHint', { fields: EDITABLE_FIELDS.join(', ') })}</p>
  {:else if !mayEditJson()}<p class="hint">{t('developer.adminOnly')}</p>{/if}
  {#snippet footer()}
    <button type="button" class="btn" onclick={() => navigator.clipboard?.writeText(raw)}>{t('developer.copy')}</button>
    {#if !readOnly}<button type="button" class="btn go" onclick={save}>{t('developer.save')}</button>{/if}
  {/snippet}
</Dialog>

<style>
  textarea {
    width: 100%;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: 13px/1.5 ui-monospace, monospace;
    resize: vertical;
  }
  p {
    margin: 8px 0 0;
    font-size: 13px;
  }
  .hint {
    color: var(--muted);
  }
  .err {
    color: var(--danger);
  }
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  .go {
    margin-left: 6px;
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
