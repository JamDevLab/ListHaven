<script lang="ts">
  // "Password & devices" on the options page: change the password, see where the account is signed in, end a session.
  import { account, accountState } from '../account/account.svelte'
  import { ApiError, type Session } from '../account/api'
  import { deviceLabel } from '../account/device'
  import { confirmDialog, promptDialog } from '../app/ask.svelte'
  import { IconPencil } from '../icons/ui'
  import { language, t } from '../i18n/i18n'

  const acct = $derived(accountState())
  let sessions = $state<Session[]>([])
  let current = $state('')
  let next = $state('')
  let busy = $state(false)
  let result = $state<{ ok: boolean; text: string } | null>(null)
  let failed = $state(false)

  async function load() {
    sessions = await account.api.sessions().catch(() => sessions) // offline: keep what is shown
  }
  $effect(() => {
    if (acct.kind === 'signedIn') void load()
  })

  const ERRORS: Record<number, string> = { 403: 'security.wrong', 422: 'security.tooShort', 429: 'account.error.rateLimited' }

  async function change(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    try {
      await account.api.changePassword({ currentPassword: current, newPassword: next })
      current = next = ''
      result = { ok: true, text: t('security.changed') }
      await load()
    } catch (err) {
      result = { ok: false, text: t((err instanceof ApiError && ERRORS[err.status]) || 'account.error.network') }
    }
    busy = false
  }

  const label = (s: Session) => s.name || (deviceLabel(s.device) ?? t('security.unknown'))

  async function end(s: Session) {
    const name = label(s)
    if (!(await confirmDialog({ title: t('security.endTitle'), message: t('security.endMessage', { name }), confirmLabel: t('security.end'), danger: true }))) return
    failed = false
    await account.api.endSession(s.id).catch((e) => (failed = !(e instanceof ApiError && e.status === 404))) // 404: already gone
    await load()
  }

  async function rename(s: Session) {
    const name = await promptDialog({ title: t('security.renameTitle'), label: t('security.name'), value: label(s), confirmLabel: t('dialog.save') })
    if (!name) return
    failed = false
    await account.api.renameSession(s.id, name.slice(0, 64)).catch(() => (failed = true))
    await load()
  }

  const date = (ms: number) => new Date(ms).toLocaleDateString(language)
</script>

{#if acct.kind === 'signedIn'}
  <section aria-labelledby="o-security">
    <h2 id="o-security">{t('security.title')}</h2>
    <ul>
      {#each sessions as s (s.id)}
        <li>
          <span class="info">
            <strong>{label(s)}</strong>
            <span class="hint">{s.current ? t('security.thisDevice') : t('security.lastUsed', { date: date(s.lastUsedAt) })}</span>
          </span>
          <span class="acts">
          <button type="button" class="btn pen" aria-label={t('security.renameNamed', { name: label(s) })} title={t('security.renameNamed', { name: label(s) })} onclick={() => rename(s)}><IconPencil size={18} /></button>
          {#if !s.current}<button type="button" class="btn" aria-label={t('security.endNamed', { name: label(s) })} onclick={() => end(s)}>{t('security.end')}</button>{/if}
          </span>
        </li>
      {/each}
    </ul>
    {#if failed}<p class="err" role="alert">{t('account.error.network')}</p>{/if}
    <form onsubmit={change}>
      <!-- Not shown: tells password managers which account the new password belongs to. -->
      <input hidden autocomplete="username" value={acct.me.handle} readonly />
      <label>{t('security.current')}<input type="password" bind:value={current} autocomplete="current-password" required /></label>
      <label>{t('security.new')}<input type="password" bind:value={next} autocomplete="new-password" minlength="8" required /></label>
      <button class="btn" disabled={busy}>{t('security.change')}</button>
    </form>
    <p class="hint">{t('security.changeHint')}</p>
    {#if result}<p class={result.ok ? 'hint' : 'err'} role={result.ok ? 'status' : 'alert'}>{result.text}</p>{/if}
  </section>
{/if}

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
    margin: 6px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    color: var(--danger);
    font-size: 13px;
  }
  ul {
    list-style: none;
    padding: 0;
    margin: 10px 0 0;
    display: grid;
    gap: 8px;
  }
  li {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 10px;
  }
  .info {
    display: grid;
    min-width: 0;
    overflow-wrap: anywhere;
  }
  .acts {
    display: flex;
    gap: 6px;
    flex: none;
  }
  .btn.pen {
    display: grid;
    place-items: center;
    width: 36px;
    padding: 0;
    border-color: transparent;
    color: var(--muted);
  }
  form {
    display: grid;
    gap: 10px;
    max-width: 400px;
    margin-top: 12px;
  }
  label {
    display: grid;
    gap: 4px;
    font-size: 13px;
    color: var(--muted);
    margin-top: 10px;
  }
  form label {
    margin-top: 0;
  }
  input {
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    min-width: 0;
  }
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
    justify-self: start;
  }
  @media (hover: hover) {
    .btn:hover {
      background: var(--tile);
    }
  }
</style>
