<script lang="ts">
  // "Reminders" on the options page: the addresses the server posts to and, in the app, the notification permission.
  import { accountState } from '../account/account.svelte'
  import { db } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { isApp } from '../app/server'
  import type { PermissionState } from '@capacitor/core'
  import { disablePush, enablePush, isSubscribed, needsHomeScreen, permission, pushSupported } from '../app/webpush'
  import { t } from '../i18n/i18n'
  import NtfySignIn from './NtfySignIn.svelte'
  import ReminderTarget from './ReminderTarget.svelte'
  import { ntfyUrl, reminderWebhookUrl, setNtfyUrl, setReminderWebhookUrl } from '../settings/userSettings'

  const saved = live(() => 0, () => ntfyUrl(db), undefined)
  const hook = live(() => 0, () => reminderWebhookUrl(db), undefined)

  // Android app only: the permission to show notifications (the module only exists there).
  const app = isApp()
  let device = $state<PermissionState | null>(null)
  const notifications = () => import('../app/notifications')
  const refreshDevice = async () => (device = await (await notifications()).notificationState().catch(() => null))
  $effect(() => {
    if (!app) return
    void refreshDevice()
    // Back from the system settings screen.
    const onVisible = () => document.visibilityState === 'visible' && void refreshDevice()
    document.addEventListener('visibilitychange', onVisible)
    return () => document.removeEventListener('visibilitychange', onVisible)
  })
  async function allow() {
    await (await notifications()).allowNotifications()
    await refreshDevice()
  }

  // Web Push for this browser: the switch shows the browser's subscription.
  const push = pushSupported()
  let pushOn = $state(false)
  let pushBusy = $state(false)
  let pushError = $state('')
  let denied = $state(false)
  $effect(() => {
    if (!push) return
    denied = permission() === 'denied'
    isSubscribed().then((v) => (pushOn = v), () => {})
  })
  async function togglePush(on: boolean) {
    pushBusy = true
    pushError = ''
    try {
      if (on) pushOn = await enablePush()
      else {
        await disablePush()
        pushOn = false
      }
    } catch (e) {
      pushError = t('options.pushFail', { reason: e instanceof Error ? e.message : String(e) })
      pushOn = await isSubscribed().catch(() => false)
    }
    denied = permission() === 'denied'
    pushBusy = false
  }
</script>

<section aria-labelledby="o-reminders">
  <h2 id="o-reminders">{t('options.reminders')}</h2>
  {#if app && device}
    <div class="device">
      {#if device === 'granted'}
        <p>{t('options.notifyOn')}</p>
      {:else}
        <button class="btn" type="button" onclick={allow}>{t('options.notifyAllow')}</button>
        {#if device === 'denied'}<p class="hint">{t('options.notifyDenied')}</p>{/if}
      {/if}
    </div>
  {/if}
  {#if push}
    <div class="device">
      <label class="switch">
        <input type="checkbox" checked={pushOn} disabled={pushBusy || accountState().kind !== 'signedIn'} onchange={(e) => togglePush(e.currentTarget.checked)} />
        <span>{t('options.push')}</span>
      </label>
      {#if accountState().kind !== 'signedIn'}<p class="hint">{t('options.pushSignIn')}</p>{/if}
      {#if denied}<p class="hint">{t('options.pushDenied')}</p>{/if}
      {#if needsHomeScreen()}<p class="hint">{t('options.pushIos')}</p>{/if}
      {#if pushError}<p class="err" role="alert">{pushError}</p>{/if}
      <p class="hint">{t('options.pushHint')}</p>
    </div>
  {/if}
  <ReminderTarget saved={saved.current} save={(url) => setNtfyUrl(db, url)} label={t('options.ntfyUrl')} placeholder="https://ntfy.sh/my-topic" invalidText={t('options.ntfyInvalid')} hint={t('options.ntfyHint')} testPath="/me/ntfy-test" />
  {#if accountState().kind === 'signedIn' && saved.current}<NtfySignIn url={saved.current} />{/if}
  <div class="hook">
    <ReminderTarget saved={hook.current} save={(url) => setReminderWebhookUrl(db, url)} label={t('options.hookUrl')} placeholder="https://gotify.example.org/message?token=…" invalidText={t('options.webhookInvalid')} hint={t('options.hookHint')} testPath="/me/webhook-test" />
  </div>
</section>

<style>
  section {
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  .hook {
    margin-top: 20px;
  }
  .device {
    margin-bottom: 16px;
  }
  .switch {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  p {
    margin: 8px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    color: var(--danger);
  }
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover {
      background: var(--tile);
    }
  }
</style>
