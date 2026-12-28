<script lang="ts">
  // Options: an overview with a search, and one page per topic. Shown inside the shell's main area.
  import { IconArrowLeft, IconBell, IconChevronRight, IconDatabase, IconInfoCircle, IconPlugConnected, IconServer, IconSettings, IconUser } from '../icons/ui'
  import { accountState } from '../account/account.svelte'
  import { route } from '../app/app.svelte'
  import { isApp } from '../app/server'
  import { t } from '../i18n/i18n'
  import { canBuzz, isTouch } from './haptic'
  import { pageIn } from './motion'
  import AboutOptions from './AboutOptions.svelte'
  import AccountSection from './AccountSection.svelte'
  import AdminSection from './AdminSection.svelte'
  import AddonsSection from './AddonsSection.svelte'
  import BackupSection from './BackupSection.svelte'
  import GeneralOptions from './GeneralOptions.svelte'
  import ImportSection from './ImportSection.svelte'
  import PhoneCalendarSection from './PhoneCalendarSection.svelte'
  import PhotosSection from './PhotosSection.svelte'
  import RemindersSection from './RemindersSection.svelte'
  import OidcSection from './OidcSection.svelte'
  import SecuritySection from './SecuritySection.svelte'
  import TokensSection from './TokensSection.svelte'

  const app = isApp()
  const signedIn = $derived(accountState().kind === 'signedIn')
  const admin = $derived.by(() => {
    const acct = accountState()
    return acct.kind === 'signedIn' && acct.me.isAdmin
  })
  /** `finds`: labels of what is on the page, for the search. */
  const pages = $derived([
    {
      id: 'general',
      Icon: IconSettings,
      finds: ['options.theme', 'options.language', 'options.doneSubtasks', 'options.quantityFromTitle', isTouch() && 'options.swipeLists', canBuzz() && 'options.vibration', 'options.listTypes', 'options.shortcuts', 'options.singleKeys'],
    },
    { id: 'account', Icon: IconUser, finds: [!signedIn && 'account.signIn', app && 'account.server', ...(signedIn ? ['security.title', 'security.change', 'account.signOut'] : [])] },
    { id: 'reminders', Icon: IconBell, finds: [app ? 'options.notifyAllow' : 'options.push', 'options.ntfyUrl', 'options.hookUrl', app && 'phoneCalendar.title'] },
    { id: 'data', Icon: IconDatabase, finds: ['backup.save', 'backup.restore', app && 'backup.auto', 'import.google', 'photos.title', 'photos.clear'] },
    { id: 'connections', Icon: IconPlugConnected, finds: [signedIn && 'tokens.title', 'options.addons', 'options.webhookUrl'] },
    ...(admin ? [{ id: 'server', Icon: IconServer, finds: ['admin.users', 'account.createInvite', 'admin.backup'] }] : []),
    { id: 'about', Icon: IconInfoCircle, finds: ['options.license', 'intro.again'] },
  ].map((p) => ({ ...p, title: t(`options.page.${p.id}`), about: t(`options.page.${p.id}About`), finds: p.finds.filter((k) => typeof k === 'string').map((k) => t(k)) })))

  const open = $derived(pages.find((p) => p.id === route.current.section))
  let query = $state('')
  const words = $derived(query.trim().toLowerCase())
  const results = $derived(
    pages.flatMap((p) => {
      const has = (text: string) => text.toLowerCase().includes(words)
      const found = words ? p.finds.filter(has).map((title) => ({ ...p, title, about: p.title })) : []
      return found.length ? found : has(p.title) || has(p.about) ? [p] : []
    }),
  )
</script>

{#key open?.id}
  <div class="page" in:pageIn|global>
    <header>
      <button class="back" aria-label={t('dialog.back')} onclick={() => route.closeSettings()}><IconArrowLeft size={20} /></button>
      <h1>{open?.title ?? t('options.title')}</h1>
    </header>

    <div class="content">
      {#if !open}
        <input type="search" aria-label={t('options.search')} placeholder={t('options.search')} bind:value={query} />
        <ul>
          {#each results as r (r.id + r.title)}
            <li>
              <button class="entry wide" onclick={() => route.openSettings(r.id)}>
                <r.Icon size={20} />
                <span class="text"><span>{r.title}</span><span class="about">{r.about}</span></span>
                <IconChevronRight size={16} />
              </button>
            </li>
          {:else}
            <li class="none" role="status">{t('options.searchNone')}</li>
          {/each}
        </ul>
      {:else if open.id === 'general'}
        <GeneralOptions />
      {:else if open.id === 'account'}
        <AccountSection />
        <OidcSection />
        <SecuritySection />
      {:else if open.id === 'reminders'}
        <RemindersSection />
        {#if app}<PhoneCalendarSection />{/if}
      {:else if open.id === 'data'}
        <BackupSection />
        <ImportSection />
        <PhotosSection />
      {:else if open.id === 'connections'}
        <TokensSection />
        <AddonsSection />
      {:else if open.id === 'server'}
        <AdminSection />
      {:else}
        <AboutOptions />
      {/if}
    </div>
  </div>
{/key}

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
    padding: 0 18px 40px;
  }
  input[type='search'] {
    width: 100%;
    height: 40px;
    margin: 8px 0 10px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
  }
  ul {
    margin: 0;
    padding: 0;
    list-style: none;
  }
  .entry {
    width: 100%;
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 12px 8px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--ink);
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    .entry:hover {
      background: var(--hover);
    }
  }
  .entry > :global(svg) {
    flex: none;
    color: var(--muted);
  }
  .text {
    flex: 1;
    min-width: 0;
    display: grid;
    font-weight: 500;
  }
  .about,
  .none {
    font-size: 13px;
    font-weight: 400;
    color: var(--muted);
  }
  .none {
    padding: 12px 8px;
  }
</style>
