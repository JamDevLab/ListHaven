import type { Attachment } from 'svelte/attachments'
import { buzz } from './haptic'
import { ms } from './motion'

/** Where a dragged item was dropped: next to an item, or onto a container (a group header). */
export type DropTarget = { id: string; place: 'before' | 'after' } | { into: string }

/** Dropped in another list: next to one of its tasks, in one of its columns, or just there. */
export interface AwayTarget {
  list: string
  next?: { id: string; place: 'before' | 'after' }
  group?: string
}

/** Asks the side bar to slide in or out on a phone (`detail`), so a task can be dropped on a list there. */
export const DRAWER_EVENT = 'listhaven:drawer'

const MOUSE_START = 6 // px of movement before a mouse press becomes a drag
export const LONG_PRESS = 350 // ms a finger must rest before it picks the item up
export const TOUCH_SLOP = 8 // px a resting finger may wobble; more means the user is scrolling
const EDGE = 56 // px from the top or bottom of the scrolled area where dragging scrolls it
const HOP = 600 // ms at the left or right edge until columns that scroll sideways move on by one
const SCROLL_STEP = 14 // px per frame right at the edge

/** Subtasks lie inside a task that can be dragged too; a task is dropped on tasks only. */
const nested = (el: HTMLElement) => !!el.parentElement?.closest('[data-drag-item]')

/** Before or after `item`: by its upper and lower half, in a grid (`data-drop-across`) by its left and right one. */
const placeAt = (item: HTMLElement, x: number, y: number) => {
  const r = item.getBoundingClientRect()
  return ('dropAcross' in item.dataset ? x < r.left + r.width / 2 : y < r.top + r.height / 2) ? 'before' : 'after'
}

/** The nearest ancestor that scrolls vertically. */
function scroller(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    if (p.scrollHeight > p.clientHeight && /auto|scroll/.test(getComputedStyle(p).overflowY)) return p
  }
  return null
}

/**
 * Pointer-based drag & drop for a vertical list (mouse, touch and pen; HTML5 drag & drop does not work on touch).
 * Targets are found under the pointer: `[data-drop-id]` (an item, before/after by its halves) or `[data-drop-into]`.
 * Only targets inside the same `within` ancestor count, so an item cannot leave its list.
 * With `away` it can also go to another list: `[data-drop-list]`, a column of tasks or a list in the side bar.
 * While hovering, the target carries `data-drop="before|after|into"` for styling; the dragged element gets `data-dragging`.
 */
export const dragSort =
  (id: string, drop: (id: string, target: DropTarget) => void, within: string, away?: (id: string, target: AwayTarget) => void): Attachment<HTMLElement> =>
  (el) => {
    let pointer = -1
    let startX = 0
    let startY = 0
    let x = 0
    let y = 0
    let area: HTMLElement | null = null
    let strip: HTMLElement | null = null
    let hopAt = 0
    let drawerAt = 0
    let frame = 0
    let dragging = false
    let timer: ReturnType<typeof setTimeout> | undefined
    let marked: HTMLElement | null = null
    let target: DropTarget | null = null
    let awayTarget: AwayTarget | null = null
    let label: HTMLElement | null = null
    let justDropped = false

    const mark = (next: HTMLElement | null, value?: string) => {
      if (marked && marked !== next) delete marked.dataset.drop
      marked = next
      if (next && value) next.dataset.drop = value
    }
    const begin = () => {
      dragging = true
      el.dataset.dragging = ''
      el.setPointerCapture(pointer)
      buzz()
      area = scroller(el)
      strip = el.closest<HTMLElement>(within)
      hopAt = drawerAt = performance.now() + HOP
      frame = requestAnimationFrame(autoScroll)
    }
    /** Runs while dragging: near an edge the list scrolls, faster the closer the pointer is. */
    const autoScroll = () => {
      if (area) {
        const r = area.getBoundingClientRect()
        const into = y < r.top + EDGE ? y - r.top - EDGE : y > r.bottom - EDGE ? y - r.bottom + EDGE : 0
        if (into) {
          area.scrollTop += Math.max(-1, Math.min(1, into / EDGE)) * SCROLL_STEP
          aim()
        }
      }
      if (strip && strip.scrollWidth > strip.clientWidth) {
        const r = strip.getBoundingClientRect()
        // Only when dragged there: a task picked up near the edge may just be sorted.
        const side = x < r.left + EDGE && x < startX - EDGE / 2 ? -1 : x > r.right - EDGE && x > startX + EDGE / 2 ? 1 : 0
        const now = performance.now()
        if (!side) hopAt = now + HOP
        else if (now >= hopAt) {
          hopAt = now + 2 * HOP
          // Whole columns, not pixels: scroll snapping would pull smaller steps back.
          strip.scrollBy({ left: side * (strip.firstElementChild as HTMLElement).offsetWidth, behavior: ms(1) ? 'smooth' : 'auto' })
        }
        if (side) aim() // another column may have come under the finger
      }
      if (away && matchMedia('(max-width: 899px)').matches) {
        const atEdge = x < EDGE / 2 && x < startX - EDGE / 2 && !(strip && strip.scrollLeft > 2)
        if (!atEdge) drawerAt = performance.now() + HOP
        else if (performance.now() >= drawerAt) {
          drawerAt = Infinity
          window.dispatchEvent(new CustomEvent(DRAWER_EVENT, { detail: true }))
        }
      }
      frame = requestAnimationFrame(autoScroll)
    }
    // On the window: a fast mouse has left the row before the drag begins and the pointer is captured.
    const listen = (on: boolean) => {
      const set = on ? window.addEventListener : window.removeEventListener
      set('pointermove', move)
      set('pointerup', up)
      set('pointercancel', up)
    }
    const end = () => {
      listen(false)
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      pointer = -1
      mark(null)
      label?.remove()
      label = null
      delete el.dataset.dragging
      if (!dragging) return
      if (away) window.dispatchEvent(new CustomEvent(DRAWER_EVENT, { detail: false }))
      dragging = false
      justDropped = true // the click that follows the release must not open the list
      setTimeout(() => (justDropped = false))
    }

    const down = (e: PointerEvent) => {
      if (!e.isPrimary || e.button !== 0) return
      e.stopPropagation() // a subtask is dragged, not the task around it
      pointer = e.pointerId
      x = startX = e.clientX
      y = startY = e.clientY
      target = awayTarget = null
      listen(true)
      if (e.pointerType !== 'mouse') timer = setTimeout(begin, LONG_PRESS)
    }
    const move = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      x = e.clientX
      y = e.clientY
      const far = Math.hypot(e.clientX - startX, e.clientY - startY)
      if (!dragging) {
        if (e.pointerType === 'mouse' ? far > MOUSE_START : far > TOUCH_SLOP) {
          if (e.pointerType === 'mouse') begin()
          else end() // the finger moved before the long press: it is a scroll
        }
        if (!dragging) return
      }
      aim()
    }
    /** Whether the pointer is over another list; marks the place there. */
    const aimAway = (under: Element | null): boolean => {
      const list = under?.closest<HTMLElement>('[data-drop-list]')
      const outside = !!list && list.dataset.dropList !== el.closest<HTMLElement>('[data-list]')?.dataset.list
      awayTarget = null
      label ??= Object.assign(document.createElement('div'), { className: 'drag-label', textContent: el.querySelector('.ttl, .nm')?.textContent ?? '' })
      if (!outside) {
        label.remove()
        return false
      }
      document.body.append(label)
      label.style.left = `${Math.min(x + 14, innerWidth - label.offsetWidth - 4)}px`
      label.style.top = `${y + 14}px`
      area = scroller(under as HTMLElement)
      target = null
      const group = under!.closest<HTMLElement>('[data-drop-into]')
      awayTarget = { list: list.dataset.dropList!, ...(group && list.contains(group) && { group: group.dataset.dropInto! }) }
      let item = under!.closest<HTMLElement>('[data-drop-id]')
      while (item && nested(item)) item = item.parentElement!.closest<HTMLElement>('[data-drop-id]')
      if (item && item !== list && list.contains(item)) {
        const place = placeAt(item, x, y)
        awayTarget.next = { id: item.dataset.dropId!, place }
        mark(item, place)
      } else mark(awayTarget.group ? group : list, 'into')
      return true
    }
    /** Finds and marks what is under the pointer. */
    const aim = () => {
      const scope = el.closest(within)
      const under = document.elementFromPoint(x, y)
      if (away && aimAway(under)) return
      const group = under?.closest<HTMLElement>('[data-drop-into]')
      let item = under?.closest<HTMLElement>('[data-drop-id]')
      while (item && (item.closest(within) !== scope || nested(item) !== nested(el))) item = item.parentElement?.closest<HTMLElement>('[data-drop-id]')
      if (under && el.contains(under)) {
        target = null // back where it came from
        mark(null)
      } else if (item) {
        const place = placeAt(item, x, y)
        target = { id: item.dataset.dropId!, place }
        mark(item, place)
      } else if (group && group.closest(within) === scope) {
        target = { into: group.dataset.dropInto! }
        mark(group, 'into')
      } else {
        target = null
        mark(null)
      }
    }
    const up = (e: PointerEvent) => {
      if (e.pointerId !== pointer) return
      const wasDragging = dragging
      const t = target
      const a = awayTarget
      end()
      if (!wasDragging || e.type !== 'pointerup') return
      if (a) away!(id, a)
      else if (t) drop(id, t)
    }
    const click = (e: MouseEvent) => {
      if (!justDropped) return
      e.stopPropagation()
      e.preventDefault()
    }
    // Once a finger has picked the item up, the page must not scroll under it.
    const touchmove = (e: TouchEvent) => dragging && e.preventDefault()
    const contextmenu = (e: Event) => pointer !== -1 && e.preventDefault()

    el.dataset.dragItem = ''
    el.addEventListener('pointerdown', down)
    el.addEventListener('click', click, true)
    el.addEventListener('touchmove', touchmove, { passive: false })
    el.addEventListener('contextmenu', contextmenu)
    return () => {
      end()
      delete el.dataset.dragItem
      el.removeEventListener('pointerdown', down)
      el.removeEventListener('click', click, true)
      el.removeEventListener('touchmove', touchmove)
      el.removeEventListener('contextmenu', contextmenu)
    }
  }
