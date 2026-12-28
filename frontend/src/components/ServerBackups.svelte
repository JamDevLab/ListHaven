<script lang="ts">
  // Options → Server, for the main admin: the backups the server makes itself, and downloading one.
  import { account } from '../account/account.svelte'
  import { ApiError, type ServerOverview } from '../account/api'
  import { apiFetch } from '../app/app.svelte'
  import { isApp } from '../app/server'
  import { language, t } from '../i18n/i18n'
  import { localToday } from '../tasks/recurrence'
  import { megabytes } from './format'
  import PasswordField from './PasswordField.svelte'

  let { overview, reload }: { overview: ServerOverview; reload: () => Promise<unknown> } = $props()

  /** Name of a stored backup; empty: the state of right now. */
  let name = $state('')
  let password = $state('')
  let busy = $state(false)
  let result = $state<{ ok: boolean; text: string } | null>(null)
  const ERRORS: Record<number, string> = { 403: 'security.wrong', 404: 'admin.backupGone', 409: 'admin.backupFailed', 429: 'account.error.rateLimited' }
  const when = (ms: number) => new Date(ms).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' })

  /** Runs one step and shows how it went. */
  async function run(step: () => Promise<string>) {
    busy = true
    result = null
    try {
      result = { ok: true, text: await step() }
    } catch (e) {
      result = { ok: false, text: t((e instanceof ApiError && ERRORS[e.status]) || 'account.error.network') }
    }
    await reload()
    busy = false
  }
  const backUpNow = () =>
    run(async () => {
      await account.api.backUpNow()
      return t('admin.backupMade')
    })
  const download = (e: SubmitEvent) => {
    e.preventDefault()
    return run(async () => {
      const res = await apiFetch('/api/v1/admin/backup', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ password, name: name || null }),
      })
      if (!res.ok) throw new ApiError(res.status)
      const url = URL.createObjectURL(await res.blob())
      Object.assign(document.createElement('a'), { href: url, download: name || `listhaven-server-${localToday()}.db` }).click()
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
      password = ''
      return t('admin.backupSaved')
    })
  }
</script>

<section aria-labelledby="o-server-backup">
  <h2 id="o-server-backup">{t('admin.backup')}</h2>
  <p class="hint">
    {overview.backupKeep ? t('admin.backupAuto', { hours: overview.backupHours, keep: overview.backupKeep }) : t('admin.backupOff')}
    {overview.backups.length ? t('admin.backupLast', { date: when(overview.backups[0].createdAt), n: overview.backups.length }) : t('admin.backupNone')}
  </p>
  {#if overview.backupFailed}<p class="err" role="alert">{t('admin.backupFailed')}</p>{/if}
  <button class="btn" disabled={busy} onclick={backUpNow}>{t('admin.backupNow')}</button>
  <p class="hint">{t('admin.backupHint')}</p>
  {#if isApp()}
    <p class="hint">{t('admin.backupBrowser')}</p>
  {:else}
    <form onsubmit={download}>
      <label>{t('admin.backupWhich')}
        <select bind:value={name}>
          <option value="">{t('admin.backupCurrent')}</option>
          {#each overview.backups as b (b.name)}<option value={b.name}>{when(b.createdAt)} ({megabytes(b.bytes)})</option>{/each}
        </select>
      </label>
      <PasswordField label={t('admin.password')} bind:value={password} autocomplete="current-password" required />
      <button class="btn" disabled={busy}>{t('admin.backupSave')}</button>
    </form>
  {/if}
  {#if result}<p class={result.ok ? 'hint' : 'err'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>{/if}
  <p class="hint">{t('admin.restoreHint')}</p>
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
  p {
    margin: 8px 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    font-size: 13px;
    color: var(--danger);
  }
  form {
    display: grid;
    gap: 10px;
    max-width: 400px;
  }
  label {
    display: grid;
    gap: 4px;
    font-size: 13px;
    color: var(--muted);
  }
  select {
    height: 36px;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
  }
  .btn {
    justify-self: start;
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover:not(:disabled) {
      background: var(--tile);
    }
  }
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
