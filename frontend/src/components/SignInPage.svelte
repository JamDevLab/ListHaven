<script lang="ts">
  // Shown instead of the app when the server requires an account (LISTHAVEN_REQUIRE_LOGIN) and none is signed in.
  // Invite and list invite links still open their pages, so new people can create their account or sign in to join.
  import { accountState } from '../account/account.svelte'
  import { route } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import AccountSection from './AccountSection.svelte'
  import InvitePage from './InvitePage.svelte'
  import JoinPage from './JoinPage.svelte'
  import OidcPage from './OidcPage.svelte'
  import ResetPage from './ResetPage.svelte'

  const kind = $derived(accountState().kind)
</script>

{#if route.current.page === 'invite'}
  <div class="invite"><InvitePage token={route.current.token ?? ''} /></div>
{:else if route.current.page === 'oidc'}
  <div class="invite"><OidcPage code={route.current.token ?? ''} /></div>
{:else if route.current.page === 'reset'}
  <div class="invite"><ResetPage token={route.current.token ?? ''} /></div>
{:else if route.current.page === 'join'}
  <div class="invite"><JoinPage token={route.current.token ?? ''} /></div>
{:else}
  <main>
    <h1>{t('app.name')}</h1>
    <p class="hint">{t('signIn.hint')}</p>
    {#if kind === 'noServer'}
      <p role="alert">{t('signIn.offline')}</p>
    {:else if kind !== 'loading'}
      <AccountSection />
    {/if}
  </main>
{/if}

<style>
  .invite {
    height: 100dvh;
    display: flex;
    background: var(--surface);
  }
  main {
    max-width: 400px;
    margin: 0 auto;
    padding: 12vh 18px 40px;
  }
  h1 {
    margin: 0 0 6px;
    font: 600 28px var(--font-display);
  }
  .hint {
    margin: 0;
    color: var(--muted);
  }
</style>
