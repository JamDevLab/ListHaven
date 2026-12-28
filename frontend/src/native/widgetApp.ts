// The widgets and the phone calendar while the app itself runs: takes over ticks when it comes to the front, and leaves fresh data when it goes.
import { App } from '@capacitor/app'
import { registerPlugin } from '@capacitor/core'
import { parseRoute } from '../app/route'
import { route, ui } from '../app/app.svelte'
import { applyToggles, phoneEvents, showOutside, type WidgetSide } from './widget'

interface WidgetPlugin {
  show(options: { data: string }): Promise<void>
  toggles(): Promise<{ toggles: string }>
  toggled(options: { ids: string }): Promise<void>
}
const plugin = registerPlugin<WidgetPlugin>('Widgets')

interface PhoneCalendarPlugin {
  status(): Promise<{ on: boolean }>
  /** Asks for the permission; `on` stays false when it is refused. */
  turnOn(): Promise<{ on: boolean }>
  /** Deletes the calendar. */
  turnOff(): Promise<void>
  show(options: { events: string }): Promise<void>
}
export const phoneCalendar = registerPlugin<PhoneCalendarPlugin>('PhoneCalendar')
export const fillPhoneCalendar = async () => phoneCalendar.show({ events: JSON.stringify(await phoneEvents()) })
const side: WidgetSide = {
  showWidgets: (data) => plugin.show({ data }),
  showInCalendar: (events) => phoneCalendar.show({ events }),
  widgetToggles: async () => (await plugin.toggles()).toggles,
  widgetToggled: (ids) => plugin.toggled({ ids }),
}

export async function startWidgets(): Promise<void> {
  // A tap in a widget or on a notification opens the app with https://localhost/#/list/… (Capacitor keeps the event until someone listens);
  // the browser comes back from the sign-in provider with de.jamdevlab.listhaven://oidc/<code>.
  await App.addListener('appUrlOpen', ({ url }) => {
    const signIn = /^de\.jamdevlab\.listhaven:\/\/(oidc\/[\w-]+)$/.exec(url)
    const hash = signIn ? `#/${signIn[1]}` : url.startsWith(`${location.origin}/#`) ? url.slice(url.indexOf('#')) : ''
    if (!hash) return
    const to = parseRoute(hash)
    route.go(to)
    if (to.postpone) ui.postpone = to.taskId // the address in the bar does not keep it
  })
  const run = async () => {
    try {
      if (document.visibilityState === 'visible') await applyToggles(side)
      else await showOutside(side)
    } catch (e) {
      console.warn('widgets:', e)
    }
  }
  document.addEventListener('visibilitychange', () => void run())
  await run()
  await showOutside(side)
}
