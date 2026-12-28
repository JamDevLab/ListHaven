<script lang="ts">
  // Says that the app has updated itself, that a new version waits, with a button to load it now, or that app and server do not match. Top of the screen, so it never covers the undo message.
  import { appUpdate, dismissNewVersion, loadNewVersion, RELEASES_URL } from '../app/update.svelte'
  import { t } from '../i18n/i18n'

  const show = (el: HTMLElement) => {
    el.showPopover()
    return () => el.hidePopover()
  }
</script>

{#if appUpdate.ask || appUpdate.done || appUpdate.outdated}
  <div class="toast" popover="manual" role="status" {@attach show}>
    {#if appUpdate.ask}
      <span>{t('update.ready')}</span>
      <button class="go" onclick={loadNewVersion}>{t('update.reload')}</button>
    {:else if appUpdate.done}
      <span>{t('update.done')}</span>
    {:else if appUpdate.outdated === 'server'}
      <span>{t('update.oldServer')}</span>
    {:else}
      <span>{t('update.newerApp')}</span>
      <a class="go" href={RELEASES_URL} target="_blank" rel="noopener">{t('update.download')}</a>
    {/if}
    {#if appUpdate.ask || appUpdate.outdated}<button onclick={dismissNewVersion}>{t('update.later')}</button>{/if}
  </div>
{/if}

<style>
  .toast {
    inset: calc(12px + env(safe-area-inset-top)) 0 auto 0;
    margin: 0 auto;
    width: max-content;
    max-width: calc(100vw - 32px);
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px 8px 8px 16px;
    border: 0;
    border-radius: 12px;
    background: var(--toast);
    color: var(--on-toast);
    box-shadow: var(--shadow);
    animation: toast-in 0.22s cubic-bezier(0.2, 0.8, 0.2, 1);
  }
  @keyframes toast-in {
    from {
      opacity: 0;
      transform: translateY(-16px);
    }
  }
  span {
    margin-right: 8px;
  }
  button,
  a {
    flex: none;
    text-decoration: none;
    padding: 6px 10px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: inherit;
    cursor: pointer;
  }
  .go {
    font-weight: 700;
  }
  @media (hover: hover) {
    button:hover,
    a:hover {
      background: color-mix(in srgb, var(--on-toast) 15%, transparent);
    }
  }
</style>
