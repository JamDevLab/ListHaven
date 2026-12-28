import type { Attachment } from 'svelte/attachments'
import { LONG_PRESS, TOUCH_SLOP } from './dragSort'
import { buzz } from './haptic'

/**
 * Holding a finger still and lifting it. Holding and moving stays a drag (dragSort), on rows that can be dragged.
 * Touch events, because dragSort captures the pointer and this element would never see it being lifted.
 */
export const hold =
  (action: () => void): Attachment<HTMLElement> =>
  (el) => {
    let timer: ReturnType<typeof setTimeout> | undefined
    let held = false
    let x = 0
    let y = 0

    const stop = () => {
      clearTimeout(timer)
      held = false
      delete el.dataset.held
    }
    const start = (e: TouchEvent) => {
      stop()
      if (e.touches.length !== 1) return
      x = e.touches[0].clientX
      y = e.touches[0].clientY
      timer = setTimeout(() => {
        held = true
        if (el.closest('[data-dragging]')) return // picked up: dragSort has marked it and vibrated
        el.dataset.held = ''
        buzz()
      }, LONG_PRESS)
    }
    const move = (e: TouchEvent) => {
      const { clientX, clientY } = e.touches[0]
      // A drop mark: at the edge of a row a small move already sorts.
      if (Math.hypot(clientX - x, clientY - y) > TOUCH_SLOP || (held && document.querySelector('[data-drop]'))) stop()
    }
    const end = (e: TouchEvent) => {
      const open = held
      stop()
      if (!open) return
      e.preventDefault() // no click on what is under the finger
      action()
    }
    const contextmenu = (e: Event) => (held || el.closest('[data-dragging]')) && e.preventDefault()

    el.dataset.hold = ''
    el.addEventListener('touchstart', start, { passive: true })
    el.addEventListener('touchmove', move, { passive: true })
    el.addEventListener('touchend', end)
    el.addEventListener('touchcancel', stop)
    el.addEventListener('contextmenu', contextmenu)
    return () => {
      stop()
      delete el.dataset.hold
      el.removeEventListener('touchstart', start)
      el.removeEventListener('touchmove', move)
      el.removeEventListener('touchend', end)
      el.removeEventListener('touchcancel', stop)
      el.removeEventListener('contextmenu', contextmenu)
    }
  }
