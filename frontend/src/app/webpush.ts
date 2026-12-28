// Web Push for this browser (not the Android app, which uses local notifications): subscribe / unsubscribe with the server's key.
import { apiFetch } from './app.svelte'
import { isApp } from './server'

export const pushSupported = (): boolean => !isApp() && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window

/** iOS delivers web push only to an app added to the Home Screen. */
export const needsHomeScreen = (): boolean =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) && !(matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone)

/** base64url (the server's VAPID key) → bytes, as `applicationServerKey` wants it. */
export function keyToBytes(key: string): Uint8Array<ArrayBuffer> {
  const bin = atob(key.replace(/-/g, '+').replace(/_/g, '/'))
  return Uint8Array.from(bin, (c) => c.charCodeAt(0))
}

const registration = () => navigator.serviceWorker.ready
export const permission = (): NotificationPermission => Notification.permission

/** Whether this browser holds a subscription (it may still be unknown to the server after a server reset; turning it on again fixes that). */
export async function isSubscribed(): Promise<boolean> {
  return !!(await (await registration()).pushManager.getSubscription())
}

const post = (path: string, body: unknown) =>
  apiFetch(`/api/v1/push/${path}`, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })

/** Asks for permission, subscribes and tells the server. Returns false when the user did not allow notifications. */
export async function enablePush(): Promise<boolean> {
  if ((await Notification.requestPermission()) !== 'granted') return false
  const res = await apiFetch('/api/v1/push/key', { credentials: 'same-origin' })
  if (!res.ok) throw new Error(`HTTP ${res.status}`)
  const { key } = (await res.json()) as { key: string }
  const reg = await registration()
  const sub = (await reg.pushManager.getSubscription()) ?? (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyToBytes(key) }))
  const saved = await post('subscribe', sub.toJSON())
  if (!saved.ok) {
    await sub.unsubscribe() // a subscription the server does not know would only look like it works
    throw new Error(`HTTP ${saved.status}`)
  }
  return true
}

/** Not `ready`: that waits forever where no service worker is installed (development). */
const current = async () => (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription()

/** After signing in: the server forgets a subscription together with its session, so tell it again about this browser's. */
export async function renewPush(): Promise<void> {
  const sub = await current()
  if (sub) await post('subscribe', sub.toJSON())
}

export async function disablePush(): Promise<void> {
  const sub = await current()
  if (!sub) return
  await post('unsubscribe', { endpoint: sub.endpoint }).catch(() => {}) // the server drops dead endpoints itself
  await sub.unsubscribe()
}
