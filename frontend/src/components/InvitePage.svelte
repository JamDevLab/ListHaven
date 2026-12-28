<script lang="ts">
  // #/invite/<token>: create an account with an invite link.
  import { IconArrowLeft } from '../icons/ui'
  import { account, accountState } from '../account/account.svelte'
  import type { FormError } from '../account/account'
  import { route } from '../app/app.svelte'
  import { language, t } from '../i18n/i18n'
  import OidcButton from './OidcButton.svelte'
  import PasswordField from './PasswordField.svelte'

  let { token }: { token: string } = $props()

  // undefined while checking, null when unknown, used, expired or no server
  let info = $state<{ expiresAt: number } | null | undefined>(undefined)
  $effect(() => {
    info = undefined
    account.inviteInfo(token).then((i) => (info = i))
  })

  let handle = $state('')
  let displayName = $state('')
  let password = $state('')
  let error = $state<FormError | null>(null)
  let busy = $state(false)

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = await account.register({ token, handle, displayName, password })
    busy = false
    // Signed in: leave the invite page. After a cancelled question the state is signed out and the page stays.
    if (!error && accountState().kind === 'signedIn') route.go({ listIds: [], taskId: null }, { replace: true })
  }
</script>

<div class="page">
  <header>
    <button class="back" aria-label={t('dialog.back')} onclick={() => route.go({ listIds: [], taskId: null }, { replace: true })}><IconArrowLeft size={20} /></button>
    <h1>{t('invite.title')}</h1>
  </header>
  <div class="content">
    {#if info === undefined}
      <p class="hint">{t('invite.checking')}</p>
    {:else if info === null}
      <p class="err" role="alert">{t('invite.invalid')}</p>
    {:else}
      <p class="hint">{t('invite.hint', { date: new Date(info.expiresAt).toLocaleDateString(language) })}</p>
      <form onsubmit={submit}>
        <label>{t('account.handle')}<input bind:value={handle} autocomplete="username" autocapitalize="none" required /></label>
        <label>{t('account.displayName')}<input bind:value={displayName} autocomplete="name" required /></label>
        <PasswordField label={t('account.password')} bind:value={password} autocomplete="new-password" minlength={8} required />
        {#if error}<p class="err" role="alert">{t(`account.error.${error}`)}</p>{/if}
        <button class="btn" disabled={busy}>{t('invite.submit')}</button>
      </form>
      <OidcButton invite={token} />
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
  .btn:disabled {
    opacity: 0.6;
    cursor: default;
  }
</style>
