// Android app only: the native side (android/…/BackupPlugin.java) that lets the user pick a place for a file
// and writes the daily backup. Loaded with a dynamic import behind `isApp()`.
import { registerPlugin } from '@capacitor/core'
import type { ListHavenDB } from '../db/db'
import { localToday } from '../tasks/recurrence'
import { createBackup } from './backup'

export interface BackupStatus {
  /** Name of the chosen folder; missing = automatic backup is off. */
  folder?: string
  /** Time (ms) of the last backup written there. */
  last?: number
}

export interface BackupPlugin {
  status(): Promise<BackupStatus>
  /** Opens the system's folder picker; the folder stays as it was when the user cancels. */
  chooseFolder(): Promise<BackupStatus>
  forgetFolder(): Promise<void>
  /** Writes `name` into the folder, then deletes all but the newest `keep` daily files. */
  writeDaily(file: { name: string; data: string; keep: number }): Promise<void>
  /** Opens the system's "save as" picker; no `uri` when the user cancels. */
  createFile(file: { name: string }): Promise<{ uri?: string }>
  writeFile(file: { uri: string; data: string }): Promise<void>
}

export const device = registerPlugin<BackupPlugin>('Backup')

export const KEEP_DAYS = 7
export const fileName = (now = new Date()): string => `listhaven-${localToday(now)}.json`

/** Writes today's backup if it is not there yet. Nothing on the device (e.g. after signing out) never replaces older files. */
export async function dailyBackup(db: ListHavenDB, plugin: BackupPlugin = device, now = new Date(), force = false): Promise<void> {
  const { folder, last } = await plugin.status()
  if (!folder || (!force && last !== undefined && localToday(new Date(last)) === localToday(now))) return
  const backup = await createBackup(db, now)
  if (!backup.tasks.length) return
  await plugin.writeDaily({ name: fileName(now), data: JSON.stringify(backup), keep: KEEP_DAYS })
}

/** Runs the daily backup at the start and whenever the app comes back to the front. */
export function startDailyBackup(db: ListHavenDB, onError: (e: unknown) => void): void {
  let running = false
  const run = async () => {
    if (running || document.visibilityState !== 'visible') return
    running = true
    try {
      await dailyBackup(db)
    } catch (e) {
      onError(e)
    } finally {
      running = false
    }
  }
  document.addEventListener('visibilitychange', () => void run())
  void run()
}
