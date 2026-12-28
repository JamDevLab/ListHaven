import { settings } from '../settings/settings.svelte'

/** A very short vibration, when a gesture takes effect or a task is ticked. Can be turned off in the options. */
export const buzz = () => void (settings.vibration === 'on' && navigator.vibrate?.(15))
/** Phones and tablets. */
export const isTouch = () => matchMedia('(pointer: coarse)').matches
/** iPhones have no vibration for web pages. */
export const canBuzz = () => 'vibrate' in navigator && isTouch()
