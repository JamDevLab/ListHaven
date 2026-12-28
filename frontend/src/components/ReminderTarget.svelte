<script lang="ts">
  // One address the server posts due reminders to (ntfy topic or webhook), with a button that sends a test.
  import { accountState } from '../account/account.svelte'
  import { apiFetch, sync } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { validNtfyUrl } from '../settings/userSettings'

  interface Props {
    saved: string | undefined
    save: (url: string | undefined) => Promise<void>
    label: string
    placeholder: string
    invalidText: string
    hint: string
    testPath: string
  }
  let { saved, save, label, placeholder, invalidText, hint, testPath }: Props = $props()

  let draft = $state<string>()
  const value = $derived(draft ?? saved ?? '')
  let invalid = $state(false)
  let result = $state<{ ok: boolean; text: string } | null>(null)
  let busy = $state(false)

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    result = null
    const text = value.trim()
    const url = text ? validNtfyUrl(text) : undefined
    invalid = url === null
    if (url === null) return
    await save(url)
    draft = undefined
  }

  async function test() {
    busy = true
    result = null
    try {
      await sync.syncNow() // the server posts to the address it has, so it must have the saved one
      const res = await apiFetch(`/api/v1${testPath}`, { method: 'POST', credentials: 'same-origin' })
      if (res.ok) result = { ok: true, text: t('options.ntfyTestOk') }
      else result = { ok: false, text: t('options.ntfyTestFail', { reason: (await res.json().catch(() => ({})))?.detail ?? `HTTP ${res.status}` }) }
    } catch {
      result = { ok: false, text: t('options.ntfyTestFail', { reason: t('options.ntfyNoServer') }) }
    }
    busy = false
  }
</script>

<form onsubmit={submit}>
  <label>
    <span>{label}</span>
    <input type="text" inputmode="url" {placeholder} autocomplete="off" {value} oninput={(e) => (draft = e.currentTarget.value)} />
  </label>
  {#if invalid}<p class="err" role="alert">{invalidText}</p>{/if}
  <div class="btns">
    <button class="btn" type="submit">{t('options.ntfySave')}</button>
    {#if accountState().kind === 'signedIn'}
      <button class="btn" type="button" disabled={busy || !!draft || !saved} onclick={test}>{t('options.ntfyTest')}</button>
    {/if}
  </div>
</form>
{#if result}<p class:err={!result.ok} role="status">{result.text}</p>{/if}
<p class="hint">{hint}</p>

<style>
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
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  .btns {
    display: flex;
    gap: 8px;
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
    .btn:hover:not(:disabled) {
      background: var(--tile);
    }
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
</style>
