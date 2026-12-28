import { flip } from 'svelte/animate'
import { crossfade, fade, fly, scale, slide } from 'svelte/transition'

// Rows only animate right after the user changed tasks on this device. Rows that appear because a
// list opens, a page loads while scrolling or the sync applies changes from elsewhere just show up,
// so a 10,000-task list never animates hundreds of rows at once.
const WINDOW_MS = 800
const DURATION = 200
// Svelte's JS transitions ignore the CSS prefers-reduced-motion rule, so every duration goes through here.
const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const ms = (d: number) => (reduced() ? 0 : d)
let pageShown = false
let changedAt = -Infinity
let tickedAt = -Infinity
let place = 0
let direction = 0

export const markUserChange = (now = performance.now()) => void (changedAt = now)
export const isRecentChange = (now = performance.now()) => now - changedAt < WINDOW_MS

// The check mark and the line through the title draw in this time (TaskRow.svelte), then the row leaves.
const TICK_MS = 220
/** Call when a tick starts to draw. */
export const markTick = (now = performance.now()) => void (tickedAt = now)
/** How long new query results wait, so the row stays until its tick is drawn. The data itself is saved at once. */
export const tickLeft = (now = performance.now()) => Math.max(0, tickedAt + ms(TICK_MS) - now)

/** Wraps the listed methods of a store so each call counts as a user change. */
export function markingChanges<T extends object>(store: T, methods: readonly (keyof T)[]): T {
  const out = { ...store }
  for (const m of methods) {
    const fn = store[m] as (...args: unknown[]) => unknown
    out[m] = ((...args: unknown[]) => (markUserChange(), fn(...args))) as T[keyof T]
  }
  return out
}

/** `in:`/`out:` for a task row: opens or closes its height. */
export const rowSlide = (node: Element) => slide(node, { duration: isRecentChange() ? ms(DURATION) : 0 })

/** `animate:` for a task row: the other rows glide to their new place. */
export const rowFlip = (node: Element, rects: { from: DOMRect; to: DOMRect }) =>
  flip(node, rects, { duration: isRecentChange() ? ms(DURATION) : 0 })

/** A ticked task moves between the open list and the done section (keyed by task id); otherwise it slides. */
export const [send, receive] = crossfade({ duration: () => (isRecentChange() ? ms(DURATION) : 0), fallback: rowSlide })

/** Shopping tile: pops in when added, shrinks away when bought. */
export const tilePop = (node: Element) => scale(node, { start: 0.8, duration: isRecentChange() ? ms(DURATION) : 0 })

/** Parts of a window that open and close: more fields, the weekdays, a recognized date. */
export const unfold = (node: Element) => slide(node, { duration: ms(DURATION) })
/** `animate:` for the rows of a window: they glide when one is moved, added or deleted. */
export const glide = (node: Element, rects: { from: DOMRect; to: DOMRect }) => flip(node, rects, { duration: ms(DURATION) })
/** A small button that appears once there is something to clear. */
export const popIn = (node: Element) => scale(node, { start: 0.5, duration: ms(150) })
/** The next (1) or previous (-1) page of something, such as a month. */
export const turnIn = (node: Element, { by }: { by: number }) => fly(node, { x: by * 36, duration: by ? ms(DURATION) : 0 })

/** Menus and popovers. */
export const menuPop = (node: Element) => fly(node, { y: -6, duration: ms(150) })

/**
 * Leaving dialog. A modal dialog keeps the page behind it inert, so it is closed for real (focus goes back
 * at once) and only kept on screen as an inert popover while it fades (see Dialog.svelte).
 * It leaves the way it came: a sheet through the bottom, a page to the right, a window in the middle shrinks.
 */
export const dialogOut = (node: Element) => {
  const el = node as HTMLDialogElement
  el.setAttribute('data-closing', '')
  // The undo message sits in the dialog it was shown over (UndoToast.svelte) and outlives it.
  const toast = el.querySelector<HTMLElement>(':scope > .toast')
  if (toast) document.body.append(toast)
  el.inert = true
  el.setAttribute('aria-hidden', 'true') // a new dialog may already be open
  if (el.open) {
    el.close()
    // A popover stays in the top layer, above a dialog that this one was opened from.
    const focused = document.activeElement as HTMLElement | null
    el.popover = 'manual'
    el.showPopover()
    if (document.activeElement !== focused) focused?.focus()
  }
  toast?.showPopover()
  // Opened again while it fades: Svelte takes this element back (and lifts `inert`) instead of making a new one.
  new MutationObserver((_, observer) => {
    if (el.inert) return
    observer.disconnect()
    for (const name of ['data-closing', 'data-pulled', 'aria-hidden', 'popover']) el.removeAttribute(name)
    el.style.transform = ''
    if (!el.isConnected) return
    el.showModal()
    el.querySelector<HTMLElement>('[data-autofocus]')?.focus()
  }).observe(el, { attributeFilter: ['inert'] })
  if (el.hasAttribute('data-pulled')) return fly(node, { y: el.offsetHeight, opacity: 1, duration: ms(200) })
  if (el.classList.contains('float')) return scale(node, { start: 0.94, duration: ms(150) })
  if (matchMedia('(min-width: 900px)').matches) return fade(node, { duration: ms(150) })
  return el.classList.contains('page') ? fly(node, { x: el.offsetWidth, opacity: 1, duration: ms(200) }) : fly(node, { y: el.offsetHeight, opacity: 1, duration: ms(200) })
}

/** Tells where the shown page is in the sidebar's order, so the next one comes in from the matching side. */
export function turnTo(next: number): void {
  if (next !== place) direction = Math.sign(next - place)
  place = next
}

/** A list or page that was just opened. Container only, never per row. */
export const pageIn = (node: Element) => {
  const first = !pageShown // opening the app is not a switch
  pageShown = true
  return fly(node, { x: direction * 32, duration: first ? 0 : ms(180) })
}
