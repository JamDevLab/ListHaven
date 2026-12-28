// Key → action mapping for the keyboard shortcuts; kept pure so it can be tested without a DOM.
export type ShortcutAction =
  | 'newTask' | 'next' | 'prev' | 'blur' | 'toggleDone' | 'toggleStar' | 'delete'
  | 'moveUp' | 'moveDown' | 'columnLeft' | 'columnRight' | 'list1' | 'list2' | 'list3' | 'list4' | 'list5' | 'list6' | 'list7' | 'list8' | 'list9'
  | 'prevList' | 'nextList' | 'settings' | 'help' | 'today' | 'calendar' | 'search' | 'moveTo' | 'dueToday'

export interface KeyInfo {
  key: string
  altKey: boolean
  ctrlKey: boolean
  metaKey: boolean
  shiftKey: boolean
  /** AltGr: Windows reports it as Ctrl+Alt, and a German keyboard needs it for [ and ]. */
  altGraph: boolean
  targetIsTyping: boolean
}

const plain: Record<string, ShortcutAction> = {
  n: 'newTask', ArrowDown: 'next', j: 'next', ArrowUp: 'prev', k: 'prev', Escape: 'blur',
  x: 'toggleDone', ' ': 'toggleDone', s: 'toggleStar', Delete: 'delete',
  m: 'moveTo', d: 'dueToday', ArrowLeft: 'prevList', ArrowRight: 'nextList',
  '[': 'prevList', ']': 'nextList', ',': 'settings', '?': 'help', t: 'today', c: 'calendar', '/': 'search',
}

const withAlt: Record<string, ShortcutAction> = { ArrowUp: 'moveUp', ArrowDown: 'moveDown', ArrowLeft: 'columnLeft', ArrowRight: 'columnRight' }

/** `singleKeys` off: only keys that type no character still work, and Space on a focused task. */
export function actionFor(e: KeyInfo, singleKeys = true): ShortcutAction | null {
  if (e.targetIsTyping) return null
  const character = e.key.length === 1
  if (character && e.key !== ' ' && !singleKeys && !e.ctrlKey && !e.metaKey) return null
  if (character && e.altGraph) return singleKeys ? (plain[e.key] ?? null) : null
  if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && e.key.toLowerCase() === 'k') return 'search'
  if (e.ctrlKey || e.metaKey) return null
  if (e.altKey) return e.shiftKey ? null : (withAlt[e.key] ?? null)
  if (/^[1-9]$/.test(e.key)) return `list${e.key}` as ShortcutAction
  return plain[e.key] ?? null
}
