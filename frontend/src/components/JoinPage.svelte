<script lang="ts">
  // #/join/<token>: join a shared list with its invite link. Signed in → one button; otherwise sign in first,
  // or create an account right here when the server allows it for this link.
  import { IconArrowLeft } from '../icons/ui'
  import { account, accountState } from '../account/account.svelte'
  import type { FormError } from '../account/account'
  import type { JoinInfo } from '../account/api'
  import { route } from '../app/app.svelte'
  import { language, t } from '../i18n/i18n'
  import AccountSection from './AccountSection.svelte'
  import PasswordField from './PasswordField.svelte'

  let { token }: { token: string } = $props()

  // undefined while checking, null when unknown, revoked, expired or no server
  let info = $state<JoinInfo | null | undefined>(undefined)
  $effect(() => {
    info = undefined
    account.joinInfo(token).then((i) => (info = i))
  })

  const kind = $derived(accountState().kind)
  let busy = $state(false)
  let failed = $state(false)
  let handle = $state('')
  let displayName = $state('')
  let password = $state('')
  let error = $state<FormError | null>(null)

  const home = () => route.go({ listIds: [], taskId: null }, { replace: true })

  async function join() {
    busy = true
    failed = false
    const listId = await account.join(token)
    busy = false
    if (listId) route.go({ listIds: [listId], taskId: null }, { replace: true })
    else failed = true
  }

  async function register(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = await account.joinWithNewAccount(token, { handle, displayName, password })
    busy = false
    // The new account is already a member; joining again only tells which list to open.
    if (!error && accountState().kind === 'signedIn') await join()
  }
</script>

<div class="page">
  <header>
    <button class="back" aria-label={t('dialog.back')} onclick={home}><IconArrowLeft size={20} /></button>
    <h1>{t('join.title')}</h1>
  </header>
  <div class="content">
    {#if info === undefined}
      <p class="hint">{t('invite.checking')}</p>
    {:else if info === null}
      <p class="err" role="alert">{t('join.invalid')}</p>
    {:else}
      <p class="offer">{t('join.offer', { name: info.listName, role: t(`role.${info.role}`) })}</p>
      <p class="hint">{t('join.until', { date: new Date(info.expiresAt).toLocaleDateString(language) })}</p>

      {#if kind === 'signedIn'}
        <button class="btn go" disabled={busy} onclick={join}>{t('join.button')}</button>
        {#if failed}<p class="err" role="alert">{t('join.invalid')}</p>{/if}
      {:else if kind !== 'loading'}
        <p class="hint">{t(info.canRegister ? 'join.signInOrRegister' : 'join.signIn')}</p>
        <AccountSection />
        {#if info.canRegister && kind !== 'noServer'}
          <h2>{t('join.newAccount')}</h2>
          <form onsubmit={register}>
            <label>{t('account.handle')}<input bind:value={handle} autocomplete="username" autocapitalize="none" required /></label>
            <label>{t('account.displayName')}<input bind:value={displayName} autocomplete="name" required /></label>
            <PasswordField label={t('account.password')} bind:value={password} autocomplete="new-password" minlength={8} required />
            {#if error}<p class="err" role="alert">{t(`account.error.${error}`)}</p>{/if}
            <button class="btn" disabled={busy}>{t('join.createAndJoin')}</button>
          </form>
        {/if}
      {/if}
    {/if}
  </div>
</div>

<style>
  .page {
    flex: 1;
    min-height: 0;
    overflow: auto;
  }
  header {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 14px 4px;
    max-width: 720px;
  }
  h1 {
    margin: 0;
    font: 600 22px var(--font-display);
  }
  h2 {
    margin: 24px 0 0;
    font: 600 17px var(--font-display);
  }
  .back {
    width: 40px;
    height: 40px;
    display: grid;
    place-items: center;
    background: none;
    border: 0;
    border-radius: 8px;
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    .back:hover {
      background: var(--tile);
    }
  }
  .content {
    max-width: 720px;
    padding: 8px 18px 40px;
  }
  p {
    margin: 6px 0 0;
  }
  .offer {
    font-size: 16px;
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
    margin-top: 12px;
  }
  label {
    display: grid;
    gap: 4px;
    font-size: 13px;
    color: var(--muted);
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
  .go {
    margin-top: 14px;
    border: 0;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  @media (hover: hover) {
    .go:hover {
      background: var(--accent);
      filter: brightness(1.08);
    }
  }
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
