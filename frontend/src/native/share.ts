// Start of the share window (ShareActivity.java).
import { mount } from 'svelte'
import '@fontsource-variable/roboto'
import '@fontsource-variable/fredoka'
import '../app.css'
import '../settings/settings.svelte' // light or dark as set in the app
import { db, seed } from '../app/app.svelte'
import { language } from '../i18n/i18n'
import type { Host } from './host'
import { taskFromShare, type Shared } from './shared'
import { showOutside } from './widget'
import ShareWindow from './ShareWindow.svelte'

export async function openShareWindow(host: Host): Promise<void> {
  document.documentElement.lang = language
  const account = (await db.syncMeta.get('accountId'))?.value as string | undefined
  // Only record here: the window closes before a sync could finish, so Android runs one afterwards.
  if (account) await db.recorder.enable(account)
  else await seed() // shared before the app was ever opened
  const shared = JSON.parse(host.shared?.() ?? '{}') as Shared
  mount(ShareWindow, {
    target: document.getElementById('app')!,
    props: {
      ...taskFromShare(shared),
      dueDate: shared.dueDate,
      list: shared.listId,
      onsaved: async () => {
        await showOutside(host).catch((e) => console.warn('widgets:', e))
        const planned = await db.reminders.count() // without an account the background run still plans the reminders
        if (account || planned) host.syncSoon?.()
        host.done()
      },
      onclose: () => host.done(),
    },
  })
}
