<script lang="ts">
  // "Move" in a notification: a later time today, tomorrow, next weekend, next week, or any other.
  import { db, lists, tasks, ui } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { postpone } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { isPast, laterToday, toTimestamp } from '../tasks/reminders'
  import { quickDates } from './dates'
  import Dialog from './Dialog.svelte'
  import DueDialog from './DueDialog.svelte'
  import { dueLabel } from './format'

  let { taskId }: { taskId: string } = $props()

  const task = live(() => taskId, (id) => db.tasks.get(id), undefined)
  const now = new Date()
  const { today, tomorrow, nextWeekend, nextWeek } = quickDates(now)
  const later = laterToday(now)
  const morning = $derived(task.current?.dueTime ?? '09:00')
  let custom = $state(false)

  const close = () => (ui.postpone = null)
  async function move(day: string, at: string) {
    const found = task.current
    close()
    if (!found) return
    // A viewer cannot change the due date, only their own reminder.
    if (await lists.canEdit(found.listId)) await postpone(found, day, at || undefined, dueLabel(day, at || undefined).text)
    await tasks.setReminder(found.id, toTimestamp(day, at || (isPast(day, '09:00') && later) || '09:00'))
  }
</script>

<Dialog title={t('postpone.title')} onclose={close} width={400} float>
  {#if task.current}<p>{task.current.title}</p>{/if}
  {#if later}<button type="button" class="row wide" onclick={() => move(today, later)}><span>{t('date.today')}</span><span class="at">{later}</span></button>{/if}
  <button type="button" class="row wide" onclick={() => move(tomorrow, morning)}><span>{t('date.tomorrow')}</span><span class="at">{morning}</span></button>
  <button type="button" class="row wide" onclick={() => move(nextWeekend, morning)}><span>{t('date.nextWeekend')}</span><span class="at">{dueLabel(nextWeekend, morning).text}</span></button>
  {#if nextWeek !== tomorrow}<button type="button" class="row wide" onclick={() => move(nextWeek, morning)}><span>{t('date.nextWeek')}</span><span class="at">{dueLabel(nextWeek, morning).text}</span></button>{/if}
  <button type="button" class="row wide" onclick={() => (custom = true)}>{t('postpone.custom')}</button>
</Dialog>
{#if custom}
  <DueDialog when={{ date: tomorrow, time: task.current?.dueTime ?? '' }} title={t('postpone.title')} repeat={false} onpick={(to) => move(to.date, to.time)} onclose={() => (custom = false)} />
{/if}

<style>
  p {
    margin: 0 0 12px;
    color: var(--muted);
    overflow-wrap: anywhere;
  }
  button {
    min-height: 44px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--hover);
    }
  }
  .row {
    display: flex;
    justify-content: space-between;
    align-items: center;
    width: 100%;
    margin-top: 8px;
    padding: 0 14px;
  }
  .at {
    color: var(--muted);
  }
</style>
