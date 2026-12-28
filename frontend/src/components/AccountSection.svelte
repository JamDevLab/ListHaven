<script lang="ts">
  // "Account & sync" on the options page: setup / sign in / signed-in info, depending on the account state.
  import { account, accountState } from '../account/account.svelte'
  import type { FormError } from '../account/account'
  import { db, lastSync, syncStatus } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { isApp, validServerAddress } from '../app/server'
  import { language, t } from '../i18n/i18n'
  import Avatar from './Avatar.svelte'
  import AvatarDialog from './AvatarDialog.svelte'
  import OidcButton from './OidcButton.svelte'
  import PasswordField from './PasswordField.svelte'

  const acct = $derived(accountState())
  let picturing = $state(false)

  // Android app only: which server to talk to (the web app uses its own address).
  const app = isApp()
  const server = live(() => acct.kind, async () => (await db.syncMeta.get('server'))?.value as string | undefined, undefined)
  let address = $state('')
  let addressError = $state(false)
  async function saveServer(e: SubmitEvent) {
    e.preventDefault()
    const valid = validServerAddress(address)
    addressError = !valid
    if (valid) await account.setServer(valid)
  }

  let code = $state('')
  let handle = $state('')
  let displayName = $state('')
  let password = $state('')
  let error = $state<FormError | null>(null)
  let busy = $state(false)

  /** Runs a form action; shows its error next to the form. */
  async function submit(e: SubmitEvent, action: () => Promise<FormError | null>) {
    e.preventDefault() // no page reload: the browser's default for a form
    busy = true
    error = await action()
    busy = false
    if (!error) password = ''
  }
</script>

<section aria-labelledby="o-account">
  <h2 id="o-account">{t('account.title')}</h2>

  {#if app && acct.kind === 'signedIn'}
    <p class="hint">{t('account.serverIs', { server: server.current ?? '' })}</p>
  {:else if app}
    <form onsubmit={saveServer}>
      <label>
        {t('account.server')}
        <input bind:value={address} placeholder={server.current ?? 'https://lists.example.org'} inputmode="url" autocapitalize="none" autocomplete="url" />
      </label>
      {#if addressError}<p class="err" role="alert">{t('account.serverInvalid')}</p>{/if}
      <button class="btn">{t('account.serverSave')}</button>
    </form>
  {/if}

  {#if app && !server.current}
    <!-- Nothing to ask before an address is known. -->
  {:else if acct.kind === 'noServer'}
    <p class="hint">{t('account.noServer')}</p>
  {:else if acct.kind === 'setup'}
    <p class="hint">{t('account.setupHint')}</p>
    <form onsubmit={(e) => submit(e, () => account.setup({ code, handle, displayName, password }))}>
      <label>{t('account.setupCode')}<input bind:value={code} autocomplete="off" required /></label>
      <label>{t('account.handle')}<input bind:value={handle} autocomplete="username" autocapitalize="none" required /></label>
      <label>{t('account.displayName')}<input bind:value={displayName} autocomplete="name" required /></label>
      <PasswordField label={t('account.password')} bind:value={password} autocomplete="new-password" minlength={8} required />
      {#if error}<p class="err" role="alert">{t(`account.error.${error}`)}</p>{/if}
      <button class="btn" disabled={busy}>{t('account.setup')}</button>
    </form>
  {:else if acct.kind === 'signedOut'}
    <form onsubmit={(e) => submit(e, () => account.login({ handle, password }))}>
      <label>{t('account.handle')}<input bind:value={handle} autocomplete="username" autocapitalize="none" required /></label>
      <PasswordField label={t('account.password')} bind:value={password} autocomplete="current-password" required />
      {#if error}<p class="err" role="alert">{t(`account.error.${error}`)}</p>{/if}
      <button class="btn" disabled={busy}>{t('account.signIn')}</button>
    </form>
    <OidcButton />
    <details>
      <summary>{t('account.forgot')}</summary>
      <p>{t('account.forgotAdmin')}</p>
      <p>{t('account.forgotSelf')}</p>
      <p><code>docker compose exec listhaven python -m listhaven.reset_password {handle.trim() || t('account.handle')}</code></p>
      <p>{t('account.forgotAfter')}</p>
    </details>
  {:else if acct.kind === 'signedIn'}
    {@const me = acct.me}
    <div class="me">
      <Avatar person={me} size={44} />
      <span><strong>{me.displayName}</strong> <span class="hint">({me.handle})</span></span>
    </div>
    {#if picturing}<AvatarDialog own person={me} save={account.setAvatar} onclose={() => (picturing = false)} />{/if}
    <p class="hint">{syncStatus() ? t(`sync.${syncStatus()}`) : ''}</p>
    <p class="hint">{lastSync() ? t('account.lastSync', { time: new Date(lastSync()!).toLocaleString(language) }) : t('account.neverSynced')}</p>
    <div class="actions">
      <button class="btn" onclick={() => (picturing = true)}>{t('avatar.edit')}</button>
      <button class="btn" onclick={() => account.signOut()}>{t('account.signOut')}</button>
    </div>
  {/if}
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
    margin: 6px 0 0;
  }
  .me {
    display: flex;
    align-items: center;
    gap: 12px;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    color: var(--danger);
    font-size: 13px;
  }
  form {
    display: grid;
    gap: 10px;
    max-width: 400px;
    margin-top: 10px;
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
  details {
    max-width: 440px;
    margin-top: 14px;
    font-size: 13px;
    color: var(--muted);
  }
  summary {
    padding: 6px 0;
    cursor: pointer;
  }
  code {
    display: block;
    padding: 8px 10px;
    border-radius: 9px;
    background: var(--tile);
    color: var(--ink);
    overflow-wrap: anywhere;
    user-select: all;
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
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
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
