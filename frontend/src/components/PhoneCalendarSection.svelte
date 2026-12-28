<script lang="ts">
  // Options → Phone calendar (Android app only): due tasks as a calendar of its own on the phone.
  import { t } from '../i18n/i18n'

  const native = () => import('../native/widgetApp')
  let on = $state<boolean | null>(null)
  let message = $state('')
  let busy = $state(false)
  $effect(() => {
    native().then(async (m) => (on = (await m.phoneCalendar.status()).on)).catch(() => {})
  })

  async function toggle(box: HTMLInputElement) {
    const { phoneCalendar, fillPhoneCalendar } = await native()
    busy = true
    message = ''
    try {
      if (box.checked) {
        on = (await phoneCalendar.turnOn()).on
        if (on) await fillPhoneCalendar()
        else message = t('phoneCalendar.denied')
      } else {
        await phoneCalendar.turnOff()
        on = false
      }
    } catch (e) {
      message = e instanceof Error ? e.message : String(e)
    }
    box.checked = !!on
    busy = false
  }
</script>

{#if on !== null}
  <section aria-labelledby="o-phone-calendar">
    <h2 id="o-phone-calendar">{t('phoneCalendar.title')}</h2>
    <label><input type="checkbox" checked={on} disabled={busy} onchange={(e) => toggle(e.currentTarget)} />{t('phoneCalendar.on')}</label>
    <p class="hint">{t('phoneCalendar.hint')}</p>
    {#if message}<p role="status">{message}</p>{/if}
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
  label {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  p {
    margin: 6px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
</style>
