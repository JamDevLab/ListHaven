<script module lang="ts">
  // A code works once. Not per instance: signing in swaps the page around this component, which makes a new one.
  let used = ''
</script>

<script lang="ts">
  // #/oidc/<code>: back from the sign-in provider. Finishes signing in or linking and leaves again.
  import { account, accountState } from '../account/account.svelte'
  import type { FormError } from '../account/account'
  import { route } from '../app/app.svelte'
  import { parseRoute } from '../app/route'
  import { t } from '../i18n/i18n'

  let { code }: { code: string } = $props()

  let error = $state<FormError | null>(null)
  const ready = $derived(accountState().kind !== 'loading') // the start still running would overwrite the result

  $effect(() => {
    if (!ready || used === code) return
    used = code
    error = null
    void account.oidcFinish(code).then((result) => {
      if ('error' in result) error = result.error
      else route.go(parseRoute(result.back), { replace: true })
    })
  })
</script>

<div class="page">
  <h1>{t('oidc.page')}</h1>
  {#if error}
    <p role="alert">{t(`account.error.${error}`)}</p>
    <button onclick={() => route.go({ listIds: [], taskId: null, page: 'settings', section: 'account' }, { replace: true })}>{t('dialog.back')}</button>
  {:else}
    <p role="status">{t('oidc.wait')}</p>
  {/if}
</div>

<style>
  .page {
    flex: 1;
    max-width: 440px;
    padding: 18px;
  }
  h1 {
    margin: 0 0 10px;
    font: 600 22px var(--font-display);
  }
  p {
    margin: 0;
    color: var(--muted);
  }
  button {
    height: 36px;
    margin-top: 14px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--tile);
    }
  }
</style>
