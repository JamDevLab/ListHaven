<script lang="ts">
  import { RELEASES_URL, REPO_URL } from '../app/update.svelte'
  import { setIntro } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { settings } from '../settings/settings.svelte'

  // Like Android's developer options: hidden from everyone who does not look for it.
  const TAPS = 7
  const LINKS = [
    ['about.source', REPO_URL],
    ['about.issues', `${REPO_URL}/issues`],
    ['about.releases', RELEASES_URL],
    ['about.notices', `${REPO_URL}/blob/HEAD/THIRD-PARTY-NOTICES.md`],
  ]
  let taps = $state(0)
  const shown = $derived(settings.developer === 'on' || taps >= TAPS)
  function tap() {
    if (++taps === TAPS) settings.developer = 'on'
  }
</script>

<section aria-labelledby="o-about">
  <h2 id="o-about">{t('options.about')}</h2>
  <p><strong>{t('app.name')}</strong> <button type="button" class="version" onclick={tap}>{__APP_VERSION__}</button> · {t('options.license')}</p>
  <p class="hint">{t('options.aboutText')}</p>
  <p class="hint">Copyright (C) 2026 JamDevLab</p>
  <button type="button" class="btn" onclick={() => setIntro(0)}>{t('intro.again')}</button>
  <ul>
    {#each LINKS as [label, href] (href)}<li><a {href} target="_blank" rel="noopener noreferrer">{t(label)}</a></li>{/each}
  </ul>
</section>

{#if shown}
  <section aria-labelledby="o-developer">
    <h2 id="o-developer">{t('developer.title')}</h2>
    <label>
      <input type="checkbox" checked={settings.developer === 'on'} onchange={(e) => (settings.developer = e.currentTarget.checked ? 'on' : 'off')} />
      {t('developer.on')}
    </label>
    <p class="hint">{t('developer.hint')}</p>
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
  .btn {
    height: 36px;
    margin-top: 10px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  ul {
    list-style: none;
    margin: 8px 0 0;
    padding: 0;
  }
  a {
    display: inline-block;
    padding: 6px 0;
    color: var(--accent);
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .version {
    padding: 0;
    border: 0;
    background: none;
    color: inherit;
  }
  label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
</style>
