// Background sync: Android opens this page without a window from time to time (SyncJob.java).
import { db, sync } from '../app/app.svelte'
import { reminderNotifications } from '../app/notifications'
import type { Host } from './host'
import { showOutside } from './widget'

export async function runInBackground(host: Host): Promise<void> {
  try {
    const account = (await db.syncMeta.get('accountId'))?.value as string | undefined
    if (account) await db.recorder.enable(account)
    let result = account ? await sync.once() : 'signedOut'
    // A date someone else changed moved this user's reminder: the server needs to know too.
    if (result === 'synced' && (await db.outbox.count())) result = await sync.once()
    if (result === 'signedOut') host.stop?.()
    host.schedule?.(JSON.stringify(await reminderNotifications()))
    if (result === 'synced') await showOutside(host)
  } finally {
    host.done()
  }
}
