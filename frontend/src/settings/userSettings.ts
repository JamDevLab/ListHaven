import { LOCAL_USER, type ListHavenDB, type UserSettings } from '../db/db'

// Per-user options that sync with the account (entity `userSettings`); written through Dexie so the recorder sees them.

const row = async (db: ListHavenDB): Promise<UserSettings> => (await db.userSettings.get(LOCAL_USER)) ?? { id: LOCAL_USER }

export const quantityFromTitle = async (db: ListHavenDB): Promise<boolean> => (await row(db)).quantityFromTitle !== false

export const setQuantityFromTitle = async (db: ListHavenDB, on: boolean): Promise<void> => {
  await db.userSettings.put({ ...(await row(db)), quantityFromTitle: on })
}

/** The ntfy topic URL, or `undefined` when off. */
export const ntfyUrl = async (db: ListHavenDB): Promise<string | undefined> => (await row(db)).ntfyUrl

export const setNtfyUrl = async (db: ListHavenDB, url: string | undefined): Promise<void> => {
  const { ntfyUrl: _old, ...rest } = await row(db)
  await db.userSettings.put(url ? { ...rest, ntfyUrl: url } : rest)
}

/** The webhook address of the Webhook add-on, or `undefined` when off. */
export const webhookUrl = async (db: ListHavenDB): Promise<string | undefined> => (await row(db)).webhookUrl

export const setWebhookUrl = async (db: ListHavenDB, url: string | undefined): Promise<void> => {
  const { webhookUrl: _old, ...rest } = await row(db)
  await db.userSettings.put(url ? { ...rest, webhookUrl: url } : rest)
}

/** The address that gets due reminders as JSON, or `undefined` when off. */
export const reminderWebhookUrl = async (db: ListHavenDB): Promise<string | undefined> => (await row(db)).reminderWebhookUrl

export const setReminderWebhookUrl = async (db: ListHavenDB, url: string | undefined): Promise<void> => {
  const { reminderWebhookUrl: _old, ...rest } = await row(db)
  await db.userSettings.put(url ? { ...rest, reminderWebhookUrl: url } : rest)
}

/** "ntfy.sh/topic" → "https://ntfy.sh/topic"; `null` unless it is an https URL of at most 500 characters. */
export function validNtfyUrl(raw: string): string | null {
  const text = raw.trim()
  let url: URL
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  const out = url.href
  return url.protocol === 'https:' && url.hostname.includes('.') && out.length <= 500 ? out : null
}
