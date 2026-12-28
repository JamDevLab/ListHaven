<script lang="ts">
  // The introduction on the first start, and again from the options: a few pages, each can be skipped.
  import { route, setIntro } from '../app/app.svelte'
  import { isApp } from '../app/server'
  import { IconArrowDown, IconBell, IconCalendarDue, IconChecklist, IconCloudCheck, IconHand, IconKeyboard, IconLayoutColumns, IconPlus, IconSettings, IconSwap, IconX } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import Dialog from './Dialog.svelte'
  import { turnIn } from './motion'

  let { at }: { at: number } = $props()

  const app = isApp()
  // How the app is used depends on the finger or the mouse, not on app or browser.
  const touch = matchMedia('(pointer: coarse)').matches
  // The swipes over the page work only on a narrow screen (Shell.svelte).
  const swipes = touch && matchMedia('(max-width: 899px)').matches
  const PAGES: { title: string; rows: [typeof IconBell, string][] }[] = [
    { title: 'intro.welcome', rows: [[IconChecklist, 'intro.what'], [IconCloudCheck, 'intro.local']] },
    { title: 'intro.lists', rows: [[IconPlus, 'intro.newList'], [IconSettings, touch ? 'intro.listSettingsTouch' : 'intro.listSettingsMouse'], [IconCalendarDue, 'intro.today']] },
    {
      title: 'intro.tasks',
      rows: touch
        ? [[IconChecklist, 'intro.open'], [IconHand, 'intro.hold'], [IconSwap, 'intro.swipe']]
        : [[IconChecklist, 'intro.open'], [IconHand, 'intro.drag'], [IconKeyboard, 'intro.keys']],
    },
    ...(swipes ? [{ title: 'intro.swipes', rows: [[IconSwap, 'intro.swipeLists'], [IconLayoutColumns, 'intro.swipeBoard'], [IconArrowDown, 'intro.pullDown']] as [typeof IconBell, string][] }] : []),
    { title: 'intro.more', rows: [[IconBell, app ? 'intro.remindApp' : 'intro.remindWeb'], [IconCloudCheck, 'intro.sync']] },
  ]
  // The stored page can be past the end when the window was narrower then.
  const n = $derived(Math.min(at, PAGES.length - 1))
  const page = $derived(PAGES[n])
  const last = $derived(n === PAGES.length - 1)
  const close = () => setIntro(null)
  let by = $state(0)
  function go(step: number) {
    by = step
    setIntro(n + step)
  }
</script>

<Dialog title={t(page.title)} onclose={close} float width={460}>
  {#snippet actions()}<button class="icon" onclick={close} aria-label={t('dialog.close')}><IconX size={20} /></button>{/snippet}
  <div class="page" aria-live="polite">
    {#key n}
      <div in:turnIn={{ by }}>
        {#if n === 0}<img src="/favicon.svg" alt="" width="72" height="72" />{/if}
        <ul>
          {#each page.rows as [Icon, text] (text)}
            <li><span class="pic"><Icon size={20} /></span><span>{t(text)}</span></li>
          {/each}
        </ul>
        {#if last}
          <div class="links">
            <button class="btn" onclick={() => route.openSettings('reminders')}>{t('intro.openReminders')}</button>
            <button class="btn" onclick={() => route.openSettings('account')}>{t('intro.openAccount')}</button>
          </div>
        {/if}
      </div>
    {/key}
  </div>
  {#snippet footer()}
    <div class="foot">
      <span class="step">{t('intro.step', { n: n + 1, of: PAGES.length })}</span>
      {#if n > 0}
        <button class="btn" onclick={() => go(-1)}>{t('dialog.back')}</button>
      {:else}
        <button class="btn" onclick={close}>{t('intro.skip')}</button>
      {/if}
      <button class="btn go" data-autofocus onclick={() => (last ? close() : go(1))}>{t(last ? 'intro.start' : 'intro.next')}</button>
    </div>
  {/snippet}
</Dialog>

<style>
  /* As high as the highest page, so the buttons stay where they are. */
  .page {
    min-height: 264px;
    overflow-x: clip;
  }
  img {
    display: block;
    margin: 10px auto 18px;
  }
  ul {
    display: grid;
    gap: 16px;
    margin: 0;
    padding: 6px 0;
    list-style: none;
  }
  li {
    display: grid;
    grid-template-columns: 40px 1fr;
    gap: 12px;
    align-items: center;
    line-height: 1.45;
  }
  .pic {
    display: grid;
    place-items: center;
    width: 40px;
    height: 40px;
    border-radius: 12px;
    background: var(--tile);
    color: var(--accent);
  }
  .links,
  .foot {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
  }
  .links {
    margin-top: 14px;
  }
  .step {
    flex: 1;
    font-size: 13px;
    color: var(--muted);
  }
  .btn {
    min-height: 40px;
    padding: 0 16px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  .btn.go {
    border-color: var(--accent);
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
</style>
