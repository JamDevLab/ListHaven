<script lang="ts">
  // Options → Backup and import: how much room large photos from the server may take on this device.
  import { db, photos } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { settings } from '../settings/settings.svelte'
  import type { Settings } from '../settings/settings'
  import { megabytes } from './format'

  const choices: { value: Settings['photoCache']; label: string }[] = [
    { value: 'off', label: t('photos.off') },
    { value: '50', label: '50 MB' },
    { value: '200', label: '200 MB' },
    { value: '1000', label: '1 GB' },
    { value: 'all', label: t('photos.all') },
  ]
  const size = live(() => 0, () => photos.cacheSize(), 0)
  const refused = live(() => 0, () => db.photos.filter((p) => p.state === 'full').count(), 0)

  async function choose(value: string) {
    settings.photoCache = value as Settings['photoCache']
    await photos.evict()
  }
</script>

<section aria-labelledby="o-photos">
  <h2 id="o-photos">{t('photos.title')}</h2>
  <label>
    <span>{t('photos.keep')}</span>
    <select value={settings.photoCache} onchange={(e) => choose(e.currentTarget.value)}>
      {#each choices as c (c.value)}<option value={c.value}>{c.label}</option>{/each}
    </select>
  </label>
  <p class="hint">{t('photos.hint')}</p>
  <div class="used">
    <span>{t('photos.used', { size: megabytes(size.current) })}</span>
    <button class="btn" disabled={!size.current} onclick={() => photos.clearCache()}>{t('photos.clear')}</button>
  </div>
  {#if refused.current}<p role="status">{t('photos.full', { n: refused.current })}</p>{/if}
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
    justify-items: start;
    gap: 6px;
  }
  select,
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  p {
    margin: 6px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .used {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 12px;
    margin-top: 12px;
  }
</style>
