<script lang="ts">
  // "Add-ons" on the options page: settings of the server's add-ons. Only the Webhook add-on has one so far.
  import { accountState } from '../account/account.svelte'
  import { apiFetch, db } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { setWebhookUrl, validNtfyUrl, webhookUrl } from '../settings/userSettings'

  let installed = $state<string[]>([])
  $effect(() => {
    if (accountState().kind !== 'signedIn') return void (installed = [])
    apiFetch('/api/v1/addons', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : []))
      .then((list: { name: string }[]) => (installed = list.map((a) => a.name)), () => {})
  })

  const saved = live(() => 0, () => webhookUrl(db), undefined)
  let draft = $state<string>()
  const value = $derived(draft ?? saved.current ?? '')
  let invalid = $state(false)

  async function save(e: SubmitEvent) {
    e.preventDefault()
    const text = value.trim()
    const url = text ? validNtfyUrl(text) : undefined // same rule: https, at most 500 characters
    invalid = url === null
    if (url === null) return
    await setWebhookUrl(db, url)
    draft = undefined
  }
</script>

<section aria-labelledby="o-addons">
  <h2 id="o-addons">{t('options.addons')}</h2>
  {#if installed.includes('webhook')}
    <form onsubmit={save}>
      <label>
        <span>{t('options.webhookUrl')}</span>
        <input type="text" inputmode="url" placeholder="https://example.org/hook" autocomplete="off" {value} oninput={(e) => (draft = e.currentTarget.value)} />
      </label>
      {#if invalid}<p class="err" role="alert">{t('options.webhookInvalid')}</p>{/if}
      <button class="btn" type="submit">{t('options.ntfySave')}</button>
    </form>
    <p class="hint">{t('options.webhookHint')}</p>
  {:else}
    <p class="hint">{t('options.addonsEmpty')}</p>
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
  label {
    display: grid;
    gap: 6px;
  }
  label span {
    font-size: 12px;
    color: var(--muted);
  }
  input {
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  form .btn {
    margin-top: 10px;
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
