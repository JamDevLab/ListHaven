<script lang="ts">
  // Where new tasks go, and when done ones are deleted or opened again.
  import { t } from '../i18n/i18n'
  import type { ListChoices } from '../lists/listStore'
  import type { ListType } from '../listtypes/listTypes'
  import { unfold } from './motion'

  let { type, choices, onchange }: { type: ListType; choices: Omit<ListChoices, 'icon'>; onchange: (change: Partial<ListChoices>) => void } = $props()

  const weeks = [1, 2, 4, 8]
</script>

<label>
  <span>{t('listSettings.newTasks')}</span>
  <select value={choices.addToTop ? 'top' : 'bottom'} onchange={(e) => onchange({ addToTop: e.currentTarget.value === 'top' })}>
    <option value="top">{t('listSettings.onTop')}</option>
    <option value="bottom">{t('listSettings.atBottom')}</option>
  </select>
</label>

{#if type.groupBy && !type.board}
  <label transition:unfold>
    <span>{t('listSettings.grouping')}</span>
    <select value={choices.grouped === false ? 'one' : 'groups'} onchange={(e) => onchange({ grouped: e.currentTarget.value === 'groups' })}>
      <option value="groups">{t('listSettings.inGroups')}</option>
      <option value="one">{t('listSettings.oneOrder')}</option>
    </select>
    <small>{t('listSettings.groupingHint')}</small>
  </label>
{/if}

<label>
  <span>{t('listSettings.autoDelete')}</span>
  <select
    value={String(choices.deleteDoneAfterWeeks ?? '')}
    onchange={(e) => onchange({ deleteDoneAfterWeeks: e.currentTarget.value ? Number(e.currentTarget.value) : null })}
  >
    <option value="">{t('listSettings.off')}</option>
    {#each weeks as n (n)}<option value={String(n)}>{n === 1 ? t('listSettings.afterOneWeek') : t('listSettings.afterWeeks', { n })}</option>{/each}
  </select>
  <small>{t('listSettings.autoDeleteHint')}</small>
</label>

{#if type.reset && type.reset !== 'manual'}
  <label transition:unfold>
    <span>{t('listSettings.resetEvery')}</span>
    <select value={choices.resetEvery ?? type.reset} onchange={(e) => onchange({ resetEvery: e.currentTarget.value as 'daily' | 'weekly' | 'off' })}>
      <option value="daily">{t('listSettings.daily')}</option>
      <option value="weekly">{t('listSettings.weekly')}</option>
      <option value="off">{t('listSettings.off')}</option>
    </select>
    <small>{t('listSettings.resetEveryHint')}</small>
  </label>
{/if}
