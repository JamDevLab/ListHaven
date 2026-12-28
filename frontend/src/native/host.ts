// The Android side of a page without Capacitor (android/…/HostedPage.java): the share window, the background sync and the widgets.
// Both load the app's own files from the app's own origin, so they use the same database as the app.
import type { WidgetSide } from './widget'

export interface Host extends WidgetSide {
  /** Share window: what the other app sent, as JSON of `Shared`. */
  shared?(): string
  /** Share window: something was saved with an account on this device; sync soon, also after the window is gone. */
  syncSoon?(): void
  /** Background sync and widgets: replaces all planned reminder notifications (JSON array for Reminders.java). */
  schedule?(notifications: string): void
  /** Background sync: shows messages about shared lists (JSON array for News.java). */
  news?(messages: string): void
  /** Background sync: nothing to sync until the app was opened again. */
  stop?(): void
  /** Closes this page. */
  done(): void
}

declare global {
  interface Window {
    ListHavenHost?: Host
  }
}
