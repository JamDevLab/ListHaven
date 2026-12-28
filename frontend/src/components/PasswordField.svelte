<script lang="ts">
  // Label and input for a password or token, with an eye that shows what was typed.
  import type { HTMLInputAttributes } from 'svelte/elements'
  import { IconEye, IconEyeOff } from '../icons/ui'
  import { t } from '../i18n/i18n'

  let { label, value = $bindable(''), ...rest }: { label: string; value?: string } & HTMLInputAttributes = $props()

  const id = $props.id()
  let shown = $state(false)
</script>

<div class="field">
  <label for={id}>{label}</label>
  <!-- Svelte allows no bind:value with a changing type. No spell check: some browsers send the text away for it. -->
  <input {...rest} {id} type={shown ? 'text' : 'password'} {value} oninput={(e) => (value = e.currentTarget.value)} autocapitalize="none" spellcheck="false" />
  <!-- mousedown would take the focus from the input and close the phone's keyboard. -->
  <button type="button" aria-label={t('account.showPassword')} aria-pressed={shown} onmousedown={(e) => e.preventDefault()} onclick={() => (shown = !shown)}>
    {#if shown}<IconEyeOff size={18} />{:else}<IconEye size={18} />{/if}
  </button>
</div>

<style>
  .field {
    position: relative;
    display: grid;
    gap: 4px;
  }
  label {
    font-size: 13px;
    color: var(--muted);
  }
  input {
    height: var(--password-height, 36px);
    padding: 0 42px 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--password-bg, var(--bg));
    color: var(--ink);
    font: inherit;
    font-size: var(--password-font, 13px);
    min-width: 0;
  }
  /* Edge draws its own eye. */
  input::-ms-reveal {
    display: none;
  }
  button {
    position: absolute;
    right: 0;
    bottom: 0;
    width: 40px;
    height: var(--password-height, 36px);
    display: grid;
    place-items: center;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      color: var(--ink);
    }
  }
</style>
