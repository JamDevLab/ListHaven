// Android opens this page without a window after a tick in a widget or a notification and once a day (SyncJob.java).
import { db } from '../app/app.svelte'
import { reminderNotifications } from '../app/notifications'
import type { Host } from './host'
import { applyToggles, resetLists, showOutside } from './widget'

export async function refreshWidgets(host: Host): Promise<void> {
  try {
    const account = (await db.syncMeta.get('accountId'))?.value as string | undefined
    if (account) await db.recorder.enable(account)
    await resetLists()
    const ticked = await applyToggles(host)
    if (ticked) host.schedule?.(JSON.stringify(await reminderNotifications())) // a ticked task rings no more
    await showOutside(host)
    if (ticked && account) host.syncSoon?.()
  } finally {
    host.done()
  }
}
