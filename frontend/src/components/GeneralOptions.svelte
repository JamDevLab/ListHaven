<script lang="ts">
  // Options → General: look, language, lists, gestures and keys of this device.
  import { flushSync } from 'svelte'
  import { db, text } from '../app/app.svelte'
  import { install, promptInstall, standalone } from '../app/install.svelte'
  import { live } from '../app/live.svelte'
  import { languageName, languages, t } from '../i18n/i18n'
  import { typeIcon } from '../lists/typeIcons'
  import { builtinListTypes } from '../listtypes/builtin'
  import { quantityFromTitle, setQuantityFromTitle } from '../settings/userSettings'
  import { settings } from '../settings/settings.svelte'
  import { canBuzz, isTouch } from './haptic'

  const quantity = live(() => 0, () => quantityFromTitle(db), true)
  const choices = [
    { value: 'hide', label: 'options.doneSubtasksHide' },
    { value: 'show', label: 'options.doneSubtasksShow' },
  ] as const
  const themes = [
    { value: 'system', label: 'options.themeSystem' },
    { value: 'light', label: 'options.themeLight' },
    { value: 'dark', label: 'options.themeDark' },
  ] as const
  const languageChoices = [
    { value: 'system', label: t('options.languageSystem') },
    ...languages.map((code) => ({ value: code, label: languageName(code) })),
  ]
  const isHidden = (id: string) => settings.hiddenListTypes.includes(id)
  const shownTypes = $derived(builtinListTypes.filter((lt) => !isHidden(lt.id)))
  const showType = (id: string, on: boolean) =>
    (settings.hiddenListTypes = on ? settings.hiddenListTypes.filter((other) => other !== id) : [...settings.hiddenListTypes, id])
  function setLanguage(value: string) {
    if (value === settings.language) return
    flushSync(() => (settings.language = value)) // saved before the reload
    location.reload()
  }
</script>

<section aria-labelledby="o-settings">
  <h2 id="o-settings">{t('options.settings')}</h2>
  <div class="row" role="group" aria-labelledby="o-theme">
    <span id="o-theme" class="lbl">{t('options.theme')}</span>
    <div class="seg">
      {#each themes as c (c.value)}
        <button aria-pressed={settings.theme === c.value} onclick={() => (settings.theme = c.value)}>{t(c.label)}</button>
      {/each}
    </div>
  </div>
  <div class="row" role="group" aria-labelledby="o-language">
    <span id="o-language" class="lbl">{t('options.language')}</span>
    <div class="seg">
      {#each languageChoices as c (c.value)}
        <button aria-pressed={settings.language === c.value} onclick={() => setLanguage(c.value)}>{c.label}</button>
      {/each}
    </div>
  </div>
  <div class="row" role="group" aria-labelledby="o-done">
    <span id="o-done" class="lbl">{t('options.doneSubtasks')}</span>
    <div class="seg">
      {#each choices as c (c.value)}
        <button aria-pressed={settings.doneSubtasks === c.value} onclick={() => (settings.doneSubtasks = c.value)}>{t(c.label)}</button>
      {/each}
    </div>
  </div>
  <p class="hint">{t('options.doneSubtasksHint')}</p>
  <label class="row check">
    <input type="checkbox" checked={quantity.current} onchange={(e) => setQuantityFromTitle(db, e.currentTarget.checked)} />
    {t('options.quantityFromTitle')}
  </label>
  <p class="hint">{t('options.quantityFromTitleHint')}</p>
  <label class="row check">
    <input type="checkbox" checked={settings.addStaysOpen === 'on'} onchange={(e) => (settings.addStaysOpen = e.currentTarget.checked ? 'on' : 'off')} />
    {t('options.addStaysOpen')}
  </label>
  {#if isTouch()}
    <label class="row check">
      <input type="checkbox" checked={settings.swipeLists === 'on'} onchange={(e) => (settings.swipeLists = e.currentTarget.checked ? 'on' : 'off')} />
      {t('options.swipeLists')}
    </label>
  {/if}
  {#if canBuzz()}
    <label class="row check">
      <input type="checkbox" checked={settings.vibration === 'on'} onchange={(e) => (settings.vibration = e.currentTarget.checked ? 'on' : 'off')} />
      {t('options.vibration')}
    </label>
  {/if}
  <p class="hint saved">{t('options.saved')}</p>
</section>

<section aria-labelledby="o-types">
  <h2 id="o-types">{t('options.listTypes')}</h2>
  <p class="hint">{t('options.listTypesHint')}</p>
  {#each builtinListTypes as lt (lt.id)}
    {@const Icon = typeIcon(lt.id)}
    <label class="row check">
      <!-- One must stay: the menu would be empty. -->
      <input type="checkbox" checked={!isHidden(lt.id)} disabled={shownTypes.length === 1 && !isHidden(lt.id)} onchange={(e) => showType(lt.id, e.currentTarget.checked)} />
      <Icon size={16} />{text(lt.name)}
    </label>
  {/each}
</section>

{#if install.event && !standalone()}
  <section aria-labelledby="o-install">
    <h2 id="o-install">{t('options.install')}</h2>
    <button class="btn" onclick={promptInstall}>{t('options.installButton')}</button>
    <p class="hint">{t('options.installHint')}</p>
  </section>
{/if}

<section aria-labelledby="o-keys">
  <h2 id="o-keys">{t('options.shortcuts')}</h2>
  <button class="btn" onclick={() => window.dispatchEvent(new CustomEvent('listhaven:shortcuts'))}>{t('options.shortcutsShow')}</button>
  <label class="row check">
    <input type="checkbox" checked={settings.singleKeys === 'on'} onchange={(e) => (settings.singleKeys = e.currentTarget.checked ? 'on' : 'off')} />
    {t('options.singleKeys')}
  </label>
  <p class="hint">{t('options.singleKeysHint')}</p>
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
  p {
    margin: 6px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .saved {
    margin-top: 12px;
  }
  /* Label above its switch: every switch starts at the same left edge, on phones and desktops. */
  .row {
    display: grid;
    justify-items: start;
    gap: 6px;
    margin-top: 12px;
  }
  .check {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .seg {
    display: inline-flex;
    padding: 3px;
    gap: 2px;
    border-radius: 10px;
    background: var(--tile);
  }
  .seg button {
    height: 30px;
    padding: 0 12px;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--ink);
    cursor: pointer;
  }
  .seg button[aria-pressed='true'] {
    background: var(--accent);
    color: var(--on-accent);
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
