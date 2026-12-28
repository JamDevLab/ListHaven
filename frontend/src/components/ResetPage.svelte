<script lang="ts">
  // #/reset/<token>: set a new password with a link from the server's admin.
  import { IconArrowLeft } from '../icons/ui'
  import { account } from '../account/account.svelte'
  import { ApiError } from '../account/api'
  import { route } from '../app/app.svelte'
  import { language, t } from '../i18n/i18n'
  import PasswordField from './PasswordField.svelte'

  let { token }: { token: string } = $props()

  // undefined while checking, null when the link does not work
  let info = $state<{ handle: string; expiresAt: number } | null | undefined>(undefined)
  let error = $state('')
  const LINK_ERRORS: Record<number, string> = { 404: 'reset.invalid', 422: 'security.tooShort', 429: 'account.error.rateLimited' }
  const textOf = (e: unknown) => t((e instanceof ApiError && LINK_ERRORS[e.status]) || 'account.error.network')
  $effect(() => {
    info = undefined
    error = ''
    account.api.resetInfo(token).then(
      (i) => (info = i),
      (e) => ((info = null), (error = textOf(e))),
    )
  })

  let password = $state('')
  let busy = $state(false)
  let done = $state(false)
  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = ''
    try {
      await account.api.resetPassword({ token, password })
      done = true
      void account.startUp() // this browser may have been signed in with that account
    } catch (e) {
      error = textOf(e)
    }
    busy = false
  }
</script>

<div class="page">
  <header>
    <button class="back" aria-label={t('dialog.back')} onclick={() => route.go({ listIds: [], taskId: null }, { replace: true })}><IconArrowLeft size={20} /></button>
    <h1>{t('reset.title')}</h1>
  </header>
  <div class="content">
    {#if done}
      <p role="status">{t('reset.done')}</p>
      <form onsubmit={(e) => (e.preventDefault(), route.go({ listIds: [], taskId: null, page: 'settings', section: 'account' }, { replace: true }))}>
        <button class="btn">{t('account.signIn')}</button>
      </form>
    {:else if info}
      <p class="hint">{t('reset.hint', { date: new Date(info.expiresAt).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) })}</p>
      <form onsubmit={submit}>
        <!-- Read only, but there: password managers save the password under this name. -->
        <label>{t('account.handle')}<input value={info.handle} autocomplete="username" readonly /></label>
        <PasswordField label={t('security.new')} bind:value={password} autocomplete="new-password" minlength={8} required />
        <button class="btn" disabled={busy}>{t('reset.submit')}</button>
      </form>
    {:else if info === undefined}
      <p class="hint">{t('reset.checking')}</p>
    {/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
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
