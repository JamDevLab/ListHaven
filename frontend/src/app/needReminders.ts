// Android app: a due date is of little use when the phone may not ring, so setting one asks for the permission again.
import { t } from '../i18n/i18n'
import { confirmDialog } from './ask.svelte'
import { isApp } from './server'

let told = false // once per app start is enough

/** Call after the user has set a due date or time. */
export async function needReminders(): Promise<void> {
  // The share window has the app's origin but not its plugins.
  if (!isApp() || window.ListHavenHost) return
  const { allowNotifications, notificationState, openNotificationSettings } = await import('./notifications')
  let display = await notificationState()
  if (display !== 'granted') display = await allowNotifications()
  if (display !== 'granted') {
    if (told) return
    told = true
    if (await confirmDialog({ title: t('needReminders.title'), message: t('needReminders.text'), confirmLabel: t('needReminders.open') })) await openNotificationSettings()
  }
}
