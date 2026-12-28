<script lang="ts">
  // The one dialog, a centered window from 900px on. On a phone: `float` for questions, choices and a few
  // fields, `page` for a lot of content, and a bottom sheet only for new tasks, where the list behind stays in view.
  // Native <dialog> gives the focus trap, Escape and the top layer for free.
  import type { Snippet } from 'svelte'
  import { IconArrowLeft, IconX } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { confirmDialog } from '../app/ask.svelte'
  import { buzz } from './haptic'
  import { dialogOut } from './motion'
  import { pullDown } from './pullDown'
  import { saveTyped } from '../app/saveTyped'

  let {
    title,
    onclose,
    children,
    footer,
    actions,
    page = false,
    width = 520,
    center = false,
    float = false,
    tall = false,
    unsaved,
  }: {
    title: string
    onclose: () => void
    children: Snippet
    footer?: Snippet
    /** Extra header buttons (left of the close button). */
    actions?: Snippet
    /** Full page on mobile. */
    page?: boolean
    width?: number
    /** Vertically centered on desktop; otherwise the window starts near the top, so it stays put when its height changes. */
    center?: boolean
    /** A small window in the middle, on phones too. With a footer, that has the button to leave. */
    float?: boolean
    /** On phones the sheet may take nearly the whole height. */
    tall?: boolean
    /** Something typed would be lost: closing asks first. */
    unsaved?: () => boolean
  } = $props()

  // Unique per dialog: a confirm can open on top of the task details.
  const titleId = $props.id()

  // Unmounting closes the dialog (restores focus); that close must not call onclose again.
  const open = (el: HTMLDialogElement) => {
    let alive = true
    el.showModal()
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    // Escape, and Back (androidBack.ts, app.svelte.ts). A file picker inside sends a `cancel` too.
    el.addEventListener('cancel', (e) => e.target === el && unsaved?.() && (e.preventDefault(), void leave()))
    el.addEventListener('close', () => {
      if (!alive || el.hasAttribute('data-closing')) return
      if (!unsaved?.()) return onclose()
      el.showModal() // the browser lets a second Escape through
      void leave()
    })
    return () => {
      alive = false
      if (!el.hasAttribute('data-closing')) el.close()
    }
  }

  let asked = false
  async function leave() {
    if (asked) return
    if (unsaved?.()) {
      asked = true
      const ok = await confirmDialog({ title: t('discard.title'), confirmLabel: t('discard.confirm'), danger: true })
      asked = false
      if (!ok) return
    }
    onclose()
  }

  /** On a phone the dialog follows a finger that pulls it down, and closes when pulled far or quickly enough. */
  const pull = (el: HTMLDialogElement) =>
    pullDown({
      enabled: () => !float && matchMedia('(max-width: 899px)').matches,
      move: (dy) => {
        el.style.transition = ''
        el.style.transform = `translateY(${dy}px)`
      },
      end: (dy, speed) => {
        const far = dy > 120 || (dy > 40 && speed > 0.5)
        if (far && !unsaved?.()) {
          el.setAttribute('data-pulled', '')
          buzz()
          saveTyped()
          onclose()
        } else {
          el.style.transition = 'transform .2s'
          el.style.transform = ''
          if (far) void leave()
        }
      },
    })(el)
</script>

<!-- The backdrop is the dialog itself, so a click whose target is the dialog is a click outside. -->
<dialog
  out:dialogOut|global
  class={['dialog', page && 'page', center && 'center', float && 'float', tall && 'tall']}
  style:--width="{width}px"
  aria-labelledby={titleId}
  {@attach open}
  {@attach pull}
  onclick={(e) => e.target === e.currentTarget && leave()}
>
  <header>
    {#if page}
      <button class="icon back" onclick={leave} aria-label={t('dialog.back')}><IconArrowLeft size={20} /></button>
    {/if}
    <h2 id={titleId}>{title}</h2>
    {@render actions?.()}
    {#if !float || !footer}<button class={['icon', page && 'desktop-only']} onclick={leave} aria-label={t('dialog.close')}><IconX size={20} /></button>{/if}
  </header>
  <div class="body">{@render children()}</div>
  {#if footer}<footer>{@render footer()}</footer>{/if}
</dialog>

<style>
  dialog {
    padding: 0;
    border: 0;
    color: var(--ink);
    background: var(--surface);
    box-shadow: var(--shadow);
    display: flex;
    flex-direction: column;
    overflow: hidden;
    /* bottom sheet */
    width: 100%;
    max-width: none;
    /* Two thirds of the screen; with the keyboard open nearly all that is left of it. */
    max-height: min(var(--visible, 100dvh) - 8px, max(67dvh, 520px));
    margin: auto 0 var(--keyboard, 0px);
    border-radius: 20px 20px 0 0;
    animation: up 0.25s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  dialog:global([data-closing]) {
    position: fixed; /* what :modal gave it */
    inset: 0;
    animation: none; /* it would come in again */
  }
  dialog:global([data-closing])::backdrop {
    animation: undim 0.2s forwards;
  }
  dialog:not([open], :popover-open) {
    display: none;
  }
  dialog::backdrop {
    background: rgb(10 14 24 / 0.45);
    animation: dim 0.2s;
  }
  /* The handle: this sheet can be pulled down. */
  dialog:not(.page, .float)::before {
    content: '';
    flex: none;
    width: 36px;
    height: 4px;
    margin: 8px auto -4px;
    border-radius: 2px;
    background: var(--ring);
  }
  dialog.tall {
    max-height: calc(var(--visible, 100dvh) - 8px);
  }
  dialog.page {
    height: var(--visible, 100dvh);
    max-height: none;
    border-radius: 0;
    animation-name: in-right;
  }
  dialog.float {
    width: min(var(--width), 100% - 32px);
    max-height: calc(var(--visible, 100dvh) - 24px);
    bottom: var(--keyboard, 0px); /* the middle of what is free */
    margin: auto;
    border-radius: 28px;
    animation-name: grow;
  }
  .float > header {
    padding: 18px 20px 6px;
  }
  header {
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 10px 10px 4px 16px;
  }
  .page > header {
    padding-left: 6px;
    border-bottom: 1px solid var(--line);
    padding-bottom: 8px;
  }
  h2 {
    flex: 1;
    min-width: 0;
    margin: 0;
    font: 600 16px var(--font-display);
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .body {
    flex: 0 1 auto;
    min-height: 0;
    overflow-y: auto;
    padding: 6px 16px 16px;
  }
  .page > .body {
    flex: 1;
    padding-top: 14px;
  }
  footer {
    padding: 10px 16px;
    border-top: 1px solid var(--line);
  }
  header :global(.icon) {
    display: grid;
    place-items: center;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  header :global(.icon[aria-pressed='true']) {
    color: var(--accent);
  }
  /* A tap would leave the hover colour behind. */
  @media (hover: hover) {
    header :global(.icon:hover) {
      background: var(--hover);
      color: var(--ink);
    }
  }
  header .desktop-only {
    display: none;
  }

  @media (min-width: 900px) {
    dialog,
    dialog.tall,
    dialog.page {
      width: var(--width);
      max-width: calc(100vw - 32px);
      height: fit-content; /* auto would stretch between the fixed top and bottom insets */
      max-height: calc(100dvh - 16vh);
      margin: 8vh auto auto;
      border-radius: 14px;
      animation-name: fade;
    }
    dialog:not(.page)::before {
      display: none;
    }
    dialog.center,
    dialog.float {
      margin: auto;
    }
    dialog.float {
      border-radius: 14px;
      animation-name: grow;
    }
    .page > .body {
      flex: 0 1 auto;
      padding-top: 6px;
    }
    header .back {
      display: none;
    }
    header .desktop-only {
      display: grid;
    }
    .page > header {
      border-bottom: 0;
      padding-left: 20px;
    }
  }

  @keyframes up {
    from {
      transform: translateY(100%);
    }
  }
  @keyframes in-right {
    from {
      transform: translateX(100%);
    }
  }
  @keyframes dim {
    from {
      background: transparent;
    }
  }
  @keyframes undim {
    to {
      background: transparent;
    }
  }
  @keyframes grow {
    from {
      opacity: 0;
      transform: scale(0.9);
    }
  }
  @keyframes fade {
    from {
      opacity: 0;
      transform: translateY(-6px);
    }
  }
</style>
