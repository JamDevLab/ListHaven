// Web Push for the generated service worker (loaded through workbox.importScripts in vite.config.ts).
// Plain JS on purpose: it is copied as is, not bundled.
const de = (self.navigator.language || '').startsWith('de')
const NEWS = {
  added: ({ who, titles, more }) => `${who} ${de ? 'hat hinzugefügt' : 'added'}: ${titles.join(', ')}${more ? ` (+${more})` : ''}`,
  assigned: ({ who, titles, more }) => `${who} ${de ? 'hat dir zugewiesen' : 'assigned to you'}: ${titles.join(', ')}${more ? ` (+${more})` : ''}`,
  shopping: ({ who }) => `${who} ${de ? 'geht einkaufen' : 'is going shopping'}`,
}
const LABELS = { done: de ? 'Erledigt' : 'Done', later: de ? 'Verschieben' : 'Move' }

self.addEventListener('push', (event) => {
  let p
  try {
    p = event.data.json()
  } catch {
    return
  }
  const actions = Array.isArray(p.actions) ? p.actions.filter((a) => LABELS[a.action]) : []
  event.waitUntil(
    self.registration.showNotification(p.title || 'ListHaven', {
      body: p.news && NEWS[p.news.kind] ? NEWS[p.news.kind](p.news) : p.body || '',
      icon: '/icon-192.png',
      // One notification per task: a repeated reminder replaces the old one.
      tag: p.taskId,
      actions: actions.map((a) => ({ action: a.action, title: LABELS[a.action] })),
      // The token inside each URL authorizes the call, so no cookie is needed.
      data: { taskId: p.taskId, listId: p.listId, urls: Object.fromEntries(actions.map((a) => [a.action, a.url])) },
    }),
  )
})

self.addEventListener('notificationclick', (event) => {
  const { taskId, listId, urls } = event.notification.data || {}
  event.notification.close()
  const url = urls && urls[event.action]
  if (url && event.action === 'done') {
    event.waitUntil(fetch(url, { method: 'POST' }).catch(() => {}))
    return
  }
  const task = taskId ? `/task/${encodeURIComponent(taskId)}${event.action === 'later' ? '/postpone' : ''}` : '' // news of a shared list has no task
  const target = `/#/list/${encodeURIComponent(listId)}${task}`
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((all) => {
      const open = all[0]
      // Navigating an open window to the hash only changes the hash, so the app keeps its state.
      if (open) return open.navigate(target).then((c) => (c || open).focus())
      return self.clients.openWindow(target)
    }),
  )
})
