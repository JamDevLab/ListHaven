import type { Attachment } from 'svelte/attachments'

interface Handlers {
  /** Read when a touch starts. */
  enabled: () => boolean
  /** The finger is `dy` px below its start. */
  move: (dy: number) => void
  /** Released after `dy` px at `speed` px/ms on average; 0 and 0 when the touch was cancelled. */
  end: (dy: number, speed: number) => void
}

/**
 * Pulling down with one finger, where nothing under it can scroll up any more.
 * Touch events and not pointer events: only they can stop the browser from scrolling or reloading the page instead.
 */
export const pullDown =
  (h: Handlers): Attachment<HTMLElement> =>
  (el) => {
    let state: 'off' | 'wait' | 'pull' = 'off'
    let startX = 0
    let startY = 0
    let startedAt = 0
    let dy = 0

    const finish = (distance: number, speed: number) => {
      const pulled = state === 'pull'
      state = 'off'
      if (pulled) h.end(distance, speed)
    }
    const start = (e: TouchEvent) => {
      finish(0, 0) // a second finger
      if (e.touches.length !== 1 || !h.enabled()) return
      if ((e.target as Element).closest('dialog') !== el.closest('dialog')) return // a dialog on top of this one
      if ((e.target as Element).closest('select')) return // its open list scrolls by itself
      for (let p = e.target as Element | null; p; p = p === el ? null : p.parentElement) if (p.scrollTop > 0) return
      state = 'wait'
      startX = e.touches[0].clientX
      startY = e.touches[0].clientY
      startedAt = e.timeStamp
    }
    const move = (e: TouchEvent) => {
      if (state === 'off') return
      dy = Math.max(0, e.touches[0].clientY - startY)
      if (state === 'wait') {
        // Prevented: a long press has already picked a row up (dragSort).
        if (e.defaultPrevented || dy <= Math.abs(e.touches[0].clientX - startX)) return cancel()
        state = 'pull'
      }
      if (e.cancelable) e.preventDefault()
      h.move(dy)
    }
    const end = (e: TouchEvent) => finish(dy, dy / Math.max(1, e.timeStamp - startedAt))
    const cancel = () => finish(0, 0)

    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: false })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', cancel)
    return () => {
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', cancel)
    }
  }
