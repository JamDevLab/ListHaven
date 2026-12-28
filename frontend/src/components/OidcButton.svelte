<script lang="ts">
  // "Continue with …": sign in through the server's OpenID Connect provider. Not shown when the server has none.
  import { account } from '../account/account.svelte'
  import type { FormError } from '../account/account'
  import { route } from '../app/app.svelte'
  import { formatRoute } from '../app/route'
  import { t } from '../i18n/i18n'

  let { invite }: { /** Creates the account when that person has none yet. */ invite?: string } = $props()

  let error = $state<FormError | null>(null)
  let busy = $state(false)
  async function go() {
    busy = true
    error = await account.oidcSignIn(invite ? '' : formatRoute(route.current), invite)
    busy = false
  }
</script>

{#if account.oidc}
  <button type="button" disabled={busy} onclick={go}>{t('oidc.continue', { name: account.oidc })}</button>
  {#if error}<p role="alert">{t(`account.error.${error}`)}</p>{/if}
{/if}

<style>
  button {
    min-height: 36px;
    margin-top: 12px;
    padding: 6px 14px;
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
  p {
    margin: 6px 0 0;
    color: var(--danger);
    font-size: 13px;
  }
</style>
