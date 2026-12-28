<script lang="ts">
  // The undo message. A manual popover sits in the browser's top layer, so it shows above open dialogs too.
  import { undoNow, undoState } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'

  const show = (el: HTMLElement) => {
    // Everything outside an open dialog is inert, so inside it is the only place where "Undo" can be tapped.
    // Svelte sets `inert` a moment before `data-closing`: a message in a window that leaves would go with it.
    const top = [...document.querySelectorAll('dialog[open]:not([data-closing], [inert])')].at(-1)
    top?.append(el)
    el.showPopover()
    return () => el.remove()
  }

  // Ctrl/Cmd+Z undoes while the message is visible (not while typing, where it undoes text).
  function onkey(e: KeyboardEvent) {
    if (!undoState.current || !(e.ctrlKey || e.metaKey) || e.key.toLowerCase() !== 'z' || e.shiftKey) return
    const el = e.target as HTMLElement
    if (el.closest('input, textarea, select, [contenteditable]')) return
    e.preventDefault()
    undoNow()
  }
</script>

<svelte:window onkeydown={onkey} />

{#if undoState.current}
  {#key undoState.current}
    <div class="toast" popover="manual" role="status" {@attach show}>
      <span>{undoState.current.message}</span>
      <button onclick={undoNow}>{t('undo.action')}</button>
    </div>
  {/key}
{/if}

<style>
  .toast {
    inset: auto 0 calc(84px + env(safe-area-inset-bottom)) 0;
    margin: 0 auto;
    width: max-content;
    max-width: calc(100vw - 32px);
    display: flex;
    align-items: center;
    gap: 16px;
    padding: 10px 10px 10px 16px;
    border: 0;
    border-radius: 12px;
    background: var(--toast);
    color: var(--on-toast);
    box-shadow: var(--shadow);
    animation: toast-in 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(var(--from, 16px));
    }
  }
  /* Over an open sheet, and with it the keyboard, the top is what stays free. */
  @media (max-width: 899px) {
    :global(:root:has(dialog[open]:not([data-closing]))) .toast {
      inset: calc(12px + env(safe-area-inset-top)) 0 auto;
      --from: -16px;
    }
  }
  @media (min-width: 900px) {
    /* Desktop: bottom left, out of the way of the lists (like Google Tasks). */
    .toast {
      inset: auto auto 24px 24px;
      margin: 0;
    }
  }
  span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  button {
    flex: none;
    padding: 6px 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    font-weight: 700;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: color-mix(in srgb, var(--on-toast) 15%, transparent);
    }
  }
</style>
