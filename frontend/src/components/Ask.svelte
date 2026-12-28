<script lang="ts">
  // Renders the question from `asking` (see app/ask.svelte.ts) in the one Dialog.
  import { asking, type Question } from '../app/ask.svelte'
  import { t } from '../i18n/i18n'
  import Dialog from './Dialog.svelte'
  import PasswordField from './PasswordField.svelte'
</script>

{#if asking.current}
  {@const q = asking.current}
  {#key q}
    {@render question(q)}
  {/key}
{/if}

{#snippet question(q: Question)}
  {@const cancel = () => q.answer(q.input ? null : false)}
  <Dialog title={q.title} onclose={cancel} width={400} float>
    <form
      id="ask-form"
      onsubmit={(e) => {
        e.preventDefault()
        const input = e.currentTarget.elements.namedItem('answer') as HTMLInputElement | null
        q.answer(input ? input.value : true)
      }}
    >
      {#if q.message}<p>{q.message}</p>{/if}
      {#if q.input?.password}
        <div class="password"><PasswordField label={q.input.label} name="answer" value={q.input.value} data-autofocus autocomplete="current-password" /></div>
      {:else if q.input}
        <label>
          <span>{q.input.label}</span>
          <input name="answer" value={q.input.value} data-autofocus autocomplete="off" />
        </label>
      {/if}
    </form>
    {#snippet footer()}
      <div class="buttons">
        <button type="button" class="secondary" onclick={cancel}>{t('dialog.cancel')}</button>
        <!-- Without an input, the confirm button gets the focus so Enter confirms. -->
        <button type="submit" form="ask-form" class={['primary', q.danger && 'danger']} data-autofocus={!q.input || undefined}>
          {q.confirmLabel}
        </button>
      </div>
    {/snippet}
  </Dialog>
{/snippet}

<style>
  p {
    margin: 0;
  }
  label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: var(--muted);
  }
  p + label,
  p + .password {
    margin-top: 12px;
  }
  .password {
    --password-height: 42px;
    --password-bg: var(--tile);
    --password-font: 15px;
  }
  input {
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--tile);
    font-size: 15px;
    color: var(--ink);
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
  .primary.danger {
    background: var(--danger);
    color: var(--on-accent);
  }
</style>
