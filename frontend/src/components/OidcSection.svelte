<script lang="ts">
  // Options → Account: link the account with the server's OpenID Connect provider, or remove the link.
  import { account, accountState } from '../account/account.svelte'
  import { route } from '../app/app.svelte'
  import { promptDialog } from '../app/ask.svelte'
  import { formatRoute } from '../app/route'
  import { t } from '../i18n/i18n'

  const acct = $derived(accountState())
  let error = $state('')

  async function change(linked: boolean) {
    const name = account.oidc
    const password = await promptDialog({
      title: t(linked ? 'oidc.unlinkTitle' : 'oidc.linkTitle', { name: name ?? '' }), label: t('security.current'), password: true, confirmLabel: t(linked ? 'oidc.unlink' : 'oidc.link'), danger: linked,
    })
    if (!password) return
    const failed = await (linked ? account.oidcUnlink(password) : account.oidcLink(formatRoute(route.current), password))
    error = failed ? t(failed === 'wrongPassword' ? 'security.wrong' : `account.error.${failed}`) : ''
  }
</script>

{#if acct.kind === 'signedIn' && acct.me.oidc && account.oidc}
  {@const { linked, hasPassword } = acct.me.oidc}
  <section aria-labelledby="o-oidc">
    <h2 id="o-oidc">{t('oidc.title', { name: account.oidc })}</h2>
    <p>{t(linked ? 'oidc.linked' : 'oidc.notLinked', { name: account.oidc })}</p>
    {#if hasPassword}<button type="button" onclick={() => change(linked)}>{t(linked ? 'oidc.unlink' : 'oidc.link')}</button>{/if}
    {#if error}<p class="err" role="alert">{error}</p>{/if}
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
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    color: var(--danger);
  }
  button {
    height: 36px;
    margin-top: 10px;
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
