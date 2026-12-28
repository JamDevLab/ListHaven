// Settings of this device; they are not synced.

export const SETTINGS_KEY = 'listhaven.settings'

export interface Settings {
  /** Done subtasks in the list: hidden, or shown ticked. Task details always show them. */
  doneSubtasks: 'hide' | 'show'
  /** `system` follows the device's light/dark mode. */
  theme: 'system' | 'light' | 'dark'
  /** The "next 7 days" part of Today, folded or not. */
  nextDays: 'show' | 'hide'
  calendarView: 'month' | 'week'
  /** A short vibration for gestures and ticking. */
  vibration: 'on' | 'off'
  /** The add dialog after a task was added: open for the next one, or closed. */
  addStaysOpen: 'on' | 'off'
  /** Swiping over the top bar or the add field changes the list. */
  swipeLists: 'on' | 'off'
  /** A board too narrow for all its columns: swipe from one to the next, or below each other. */
  boardColumns: 'swipe' | 'stacked'
  /** Large photos kept from the server, in MB. Previews always stay, and so do photos the server does not have. */
  photoCache: 'off' | '50' | '200' | '1000' | 'all'
  /** Shortcuts of a single character. WCAG 2.1.4 asks for a switch: voice input can trigger them by accident. */
  singleKeys: 'on' | 'off'
  /** Shows the stored data of a task as JSON; turned on in the options by tapping the version. */
  developer: 'on' | 'off'
  /** Ids of list types the "New list" dialog leaves out. */
  hiddenListTypes: string[]
  /** `system` follows the browser or phone, also when the app does not know the stored one (i18n.ts). */
  language: string
}

export const DEFAULT_SETTINGS: Settings = { doneSubtasks: 'hide', theme: 'system', nextDays: 'show', calendarView: 'month', vibration: 'on', addStaysOpen: 'on', swipeLists: 'on', boardColumns: 'swipe', photoCache: '200', singleKeys: 'on', developer: 'off', hiddenListTypes: [], language: 'system' }

const ALLOWED: { [K in Exclude<keyof Settings, 'language' | 'hiddenListTypes'>]: readonly Settings[K][] } = {
  doneSubtasks: ['hide', 'show'],
  theme: ['system', 'light', 'dark'],
  nextDays: ['show', 'hide'],
  calendarView: ['month', 'week'],
  vibration: ['on', 'off'],
  addStaysOpen: ['on', 'off'],
  swipeLists: ['on', 'off'],
  boardColumns: ['swipe', 'stacked'],
  photoCache: ['off', '50', '200', '1000', 'all'],
  singleKeys: ['on', 'off'],
  developer: ['on', 'off'],
}

/** Most bytes the photo cache may take. */
export const photoCacheBytes = (choice: Settings['photoCache']): number => (choice === 'all' ? Infinity : choice === 'off' ? 0 : Number(choice) * 1e6)

/** Stored settings, with defaults for anything missing, unknown or unreadable. */
export function readSettings(raw: string | null): Settings {
  let stored: Record<string, unknown> = {}
  try {
    stored = JSON.parse(raw ?? '{}') ?? {}
  } catch {
    // Broken storage must never keep the app from starting.
  }
  const pick = <K extends keyof typeof ALLOWED>(key: K): Settings[K] =>
    (ALLOWED[key] as readonly unknown[]).includes(stored[key]) ? (stored[key] as Settings[K]) : DEFAULT_SETTINGS[key]
  return { doneSubtasks: pick('doneSubtasks'), theme: pick('theme'), nextDays: pick('nextDays'), calendarView: pick('calendarView'), vibration: pick('vibration'), addStaysOpen: pick('addStaysOpen'), swipeLists: pick('swipeLists'), boardColumns: pick('boardColumns'), photoCache: pick('photoCache'), singleKeys: pick('singleKeys'), developer: pick('developer'), hiddenListTypes: Array.isArray(stored.hiddenListTypes) ? stored.hiddenListTypes.filter((id) => typeof id === 'string') : [], language: typeof stored.language === 'string' ? stored.language : 'system' }
}
