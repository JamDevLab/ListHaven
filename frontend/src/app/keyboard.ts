// Safari lays the on-screen keyboard over the page. Other browsers make the page smaller (interactive-widget in index.html),
// so there nothing is covered and the two values stay unset.

/** Sets --visible (height above the keyboard) and --keyboard (what it covers) for the dialogs. */
export function followKeyboard(): void {
  const view = window.visualViewport
  if (!view) return
  const update = () => {
    const covered = view.scale === 1 ? innerHeight - view.height - view.offsetTop : 0 // zoomed in, the difference is the zoom
    const { style } = document.documentElement
    if (covered < 80) {
      style.removeProperty('--visible')
      style.removeProperty('--keyboard')
    } else {
      style.setProperty('--visible', `${view.height}px`)
      style.setProperty('--keyboard', `${covered}px`)
    }
  }
  view.addEventListener('resize', update)
  view.addEventListener('scroll', update)
}
