<script lang="ts">
  // "API tokens" on the options page: create (shown once), list and revoke tokens for scripts and integrations.
  import { accountState } from '../account/account.svelte'
  import { apiFetch } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import { language, t } from '../i18n/i18n'

  interface Token {
    id: string
    name: string
    readOnly: boolean
    createdAt: number
    lastUsedAt: number | null
  }

  let tokens = $state<Token[]>([])
  let name = $state('')
  let readOnly = $state(false)
  let created = $state<string | null>(null)
  let copied = $state(false)
  let error = $state(false)
  let tokenInput = $state<HTMLInputElement>()

  const call = (method: string, path = '', body?: unknown) =>
    apiFetch(`/api/v1/me/tokens${path}`, {
      method,
      credentials: 'same-origin',
      headers: body === undefined ? undefined : { 'content-type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  async function load() {
    try {
      const res = await call('GET')
      if (res.ok) tokens = await res.json()
    } catch {
      // Offline: keep what is shown.
    }
  }
  $effect(() => {
    if (accountState().kind === 'signedIn') void load()
  })

  async function create(e: SubmitEvent) {
    e.preventDefault()
    error = false
    copied = false
    try {
      const res = await call('POST', '', { name: name.trim(), readOnly })
      if (!res.ok) throw new Error()
      created = (await res.json()).token
      name = ''
      readOnly = false
      await load()
    } catch {
      error = true
    }
  }

  async function revoke(token: Token) {
    const ok = await confirmDialog({
      title: t('tokens.revokeTitle'),
      message: t('tokens.revokeMessage', { name: token.name }),
      confirmLabel: t('tokens.revoke'),
      danger: true,
    })
    if (!ok) return
    await call('DELETE', `/${encodeURIComponent(token.id)}`).catch(() => {})
    await load()
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(created!)
      copied = true
    } catch {
      tokenInput?.select() // no clipboard permission (plain http): select so Ctrl+C works
    }
  }

  const date = (ms: number) => new Date(ms).toLocaleDateString(language)
</script>

{#if accountState().kind === 'signedIn'}
  <section aria-labelledby="o-tokens">
    <h2 id="o-tokens">{t('tokens.title')}</h2>
    <p class="hint">{t('tokens.hint')}</p>
    {#if tokens.length}
      <ul>
        {#each tokens as token (token.id)}
          <li>
            <span class="info">
              <strong>{token.name}</strong>
              <span class="hint">
                {token.readOnly ? t('tokens.readOnly') : t('tokens.fullAccess')} · {t('tokens.created', { date: date(token.createdAt) })} ·
                {token.lastUsedAt ? t('tokens.lastUsed', { date: date(token.lastUsedAt) }) : t('tokens.neverUsed')}
              </span>
            </span>
            <button type="button" class="btn" aria-label={t('tokens.revokeNamed', { name: token.name })} onclick={() => revoke(token)}>{t('tokens.revoke')}</button>
          </li>
        {/each}
      </ul>
    {/if}
    <form onsubmit={create}>
      <label>{t('tokens.name')}<input bind:value={name} maxlength="64" autocomplete="off" required /></label>
      <label class="check"><input type="checkbox" bind:checked={readOnly} />{t('tokens.readOnlyLabel')}</label>
      <button class="btn" type="submit">{t('tokens.create')}</button>
    </form>
    {#if error}<p class="err" role="alert">{t('account.error.network')}</p>{/if}
    {#if created}
      <label>{t('tokens.shownOnce')}
        <span class="copyrow">
          <input readonly value={created} bind:this={tokenInput} onfocus={(e) => e.currentTarget.select()} />
          <button type="button" class="btn" onclick={copy}>{copied ? t('account.copied') : t('account.copy')}</button>
        </span>
      </label>
    {/if}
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
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .check input {
    height: auto;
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
  .copyrow {
    display: flex;
    gap: 8px;
    max-width: 440px;
  }
  .copyrow input {
    flex: 1;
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
