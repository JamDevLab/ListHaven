<script lang="ts">
  // Sign-in for a protected ntfy topic. It is stored on the server only, which never sends it back.
  import { account } from '../account/account.svelte'
  import { ApiError } from '../account/api'
  import { sync } from '../app/app.svelte'
  import { t } from '../i18n/i18n'

  /** The saved topic address; the sign-in belongs to its server. */
  let { url }: { url: string } = $props()

  let set = $state<boolean | null>(null) // null: not known (offline or an older server)
  let kind = $state<'token' | 'password'>('token')
  let token = $state('')
  let user = $state('')
  let password = $state('')
  let busy = $state(false)
  let error = $state('')

  async function load() {
    set = (await account.api.ntfySignIn().catch(() => null))?.set ?? null
  }
  $effect(() => {
    void url
    void sync.syncNow().then(load, load) // the server must know the saved address first
  })

  async function run(action: () => Promise<void>) {
    busy = true
    error = ''
    try {
      await action()
      token = user = password = ''
    } catch (e) {
      error = t(e instanceof ApiError && e.status === 422 ? 'ntfy.invalid' : 'account.error.network')
    }
    await load()
    busy = false
  }
  function save(e: SubmitEvent) {
    e.preventDefault()
    void run(() => account.api.setNtfySignIn(kind === 'token' ? { token } : { user, password }))
  }
</script>

{#if set !== null}
  <details>
    <summary>{t(set ? 'ntfy.signInSet' : 'ntfy.signIn')}</summary>
    <form onsubmit={save}>
      <label>
        <span>{t('ntfy.kind')}</span>
        <select bind:value={kind}>
          <option value="token">{t('ntfy.token')}</option>
          <option value="password">{t('ntfy.password')}</option>
        </select>
      </label>
      {#if kind === 'token'}
        <label><span>{t('ntfy.token')}</span><input type="password" bind:value={token} placeholder="tk_…" autocomplete="off" maxlength="256" required /></label>
      {:else}
        <label><span>{t('ntfy.user')}</span><input bind:value={user} autocomplete="off" autocapitalize="none" maxlength="128" pattern="[^:]+" required /></label>
        <label><span>{t('ntfy.passwordField')}</span><input type="password" bind:value={password} autocomplete="new-password" maxlength="256" required /></label>
      {/if}
      <div class="btns">
        <button class="btn" disabled={busy}>{t('ntfy.save')}</button>
        {#if set}<button class="btn" type="button" disabled={busy} onclick={() => run(() => account.api.removeNtfySignIn())}>{t('ntfy.remove')}</button>{/if}
      </div>
    </form>
    {#if error}<p class="err" role="alert">{error}</p>{/if}
    <p class="hint">{t('ntfy.hint')}</p>
  </details>
{/if}

<style>
  details {
    margin-top: 12px;
  }
  summary {
    cursor: pointer;
  }
  form {
    display: grid;
    gap: 10px;
    max-width: 400px;
    margin-top: 10px;
  }
  label {
    display: grid;
    gap: 6px;
  }
  label span {
    font-size: 12px;
    color: var(--muted);
  }
  input,
  select,
  .btn {
    height: 36px;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  .btn {
    padding: 0 14px;
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover:not(:disabled) {
      background: var(--tile);
    }
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .btns {
    display: flex;
    gap: 8px;
  }
  p {
    margin: 8px 0 0;
    font-size: 13px;
  }
  .hint {
    color: var(--muted);
  }
  .err {
    color: var(--danger);
  }
</style>
