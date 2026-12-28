import type { Attachment } from 'svelte/attachments'

interface Handlers {
  /** Return false to disable swiping (read when a touch starts). */
  enabled: () => boolean
  right: () => void
  left: () => void
  /** Makes it work with the mouse too: which ways lead somewhere. The row only moves there. */
  can?: (side: 'left' | 'right') => boolean
}

const THRESHOLD = 56
const MAX_OFFSET = 72
const INDENT = 32 // px a subtask stands further in; the mouse moves the row by just that

/**
 * Horizontal swipe on touch and pen; the row follows the finger and snaps back on release.
 * With the mouse it runs beside dragSort, which does nothing as long as the pointer is over the row it took: only there this counts.
 */
export const swipe =
  (h: Handlers): Attachment<HTMLElement> =>
  (el) => {
    let startX = 0
    let startY = 0
    let dx = 0
    let id = -1
    let dragging = false

    const reset = () => {
      el.style.transform = ''
      el.style.transition = 'transform .15s'
    }
    const mouseDown = (from: PointerEvent) => {
      if (from.button !== 0 || !h.can) return
      let side: 'left' | 'right' | null = null
      const stop = new AbortController()
      const { signal } = stop
      const over = (e: PointerEvent) => {
        const r = el.getBoundingClientRect()
        const by = e.clientX - from.clientX
        const to = by > 0 ? 'right' : 'left'
        side = Math.abs(by) >= INDENT && e.clientY >= r.top && e.clientY <= r.bottom && h.can!(to) ? to : null
        el.style.transition = 'transform .15s'
        el.style.transform = side ? `translateX(${side === 'right' ? INDENT : -INDENT}px)` : ''
      }
      const end = (e: PointerEvent) => {
        stop.abort()
        reset()
        if (side && e.type === 'pointerup') h[side]()
      }
      // On the window: dragSort captures the pointer for the element around the row.
      window.addEventListener('pointermove', over, { signal })
      window.addEventListener('pointerup', end, { signal })
      window.addEventListener('pointercancel', end, { signal })
    }
    const down = (e: PointerEvent) => {
      if (!e.isPrimary || !h.enabled()) return
      if (e.pointerType === 'mouse') return mouseDown(e)
      id = e.pointerId
      startX = e.clientX
      startY = e.clientY
      dx = 0
      dragging = false
      el.style.transition = ''
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      dx = e.clientX - startX
      if (!dragging) {
        if (Math.abs(e.clientY - startY) > 10 && Math.abs(e.clientY - startY) > Math.abs(dx)) id = -1 // vertical scroll wins
        else if (Math.abs(dx) > 10) {
          dragging = true
          el.setPointerCapture(id)
        }
        return
      }
      el.style.transform = `translateX(${Math.max(-MAX_OFFSET, Math.min(MAX_OFFSET, dx))}px)`
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== id) return
      id = -1
      if (!dragging) return
      dragging = false
      reset()
      if (dx > THRESHOLD) h.right()
      else if (dx < -THRESHOLD) h.left()
    }
    // A drag ends with a click on the row body; swallow it.
    const click = (e: MouseEvent) => {
      if (Math.abs(dx) > 10) {
        e.stopPropagation()
        e.preventDefault()
        dx = 0
      }
    }
    el.style.touchAction = 'pan-y'
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', up)
    el.addEventListener('click', click, true)
    return () => {
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('pointermove', move)
      el.removeEventListener('pointerup', up)
      el.removeEventListener('pointercancel', up)
      el.removeEventListener('click', click, true)
    }
  }
