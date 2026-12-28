// The swipe hint shows once on a screen (not per column) and never again after it was dismissed.
let claimed = false
const KEY = 'listhaven.swipeHintSeen'

export function claimSwipeHint(): boolean {
  if (claimed || !matchMedia('(pointer: coarse)').matches) return false
  try {
    if (localStorage.getItem(KEY)) return false
  } catch {
    /* storage blocked: show it once per page load */
  }
  claimed = true
  return true
}

export function dismissSwipeHint() {
  try {
    localStorage.setItem(KEY, '1')
  } catch {
    /* ignore */
  }
}
