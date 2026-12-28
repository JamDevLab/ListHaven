import { readSettings, SETTINGS_KEY as KEY, type Settings } from './settings'

const load = () => {
  try {
    return readSettings(localStorage.getItem(KEY))
  } catch {
    return readSettings(null) // storage blocked (private mode)
  }
}

/** Reactive settings of this device; assign a field to change and save it. */
export const settings = $state<Settings>(load())

$effect.root(() => {
  // app.css switches colours on <html data-theme>; without the attribute it follows the system.
  $effect(() => {
    if (settings.theme === 'system') delete document.documentElement.dataset.theme
    else document.documentElement.dataset.theme = settings.theme
  })
  $effect(() => {
    const json = JSON.stringify(settings)
    try {
      localStorage.setItem(KEY, json)
    } catch {
      // Not saved; the choice still applies until reload.
    }
  })
})
