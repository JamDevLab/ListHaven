<script lang="ts">
  // The list group of a list, with an entry that makes a new one.
  import { promptDialog } from '../app/ask.svelte'
  import { lists } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'

  let { value, onchange }: { value: string | null; onchange: (groupId: string | null) => void } = $props()

  const groups = live(() => 0, () => lists.groups(), [])
  const NEW_GROUP = '__new'

  async function choose(e: Event & { currentTarget: HTMLSelectElement }) {
    const select = e.currentTarget
    if (select.value !== NEW_GROUP) return onchange(select.value || null)
    const name = await promptDialog({ title: t('shell.newGroup'), label: t('shell.groupName'), confirmLabel: t('dialog.save') })
    // Reset first: on cancel the select must show the real group again.
    select.value = value ?? ''
    if (name) onchange((await lists.createGroup(name)).id)
  }
</script>

<label>
  <span>{t('listSettings.group')}</span>
  <select value={value ?? ''} onchange={choose}>
    <option value="">{t('listSettings.noGroup')}</option>
    {#each groups.current as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
    <option value={NEW_GROUP}>{t('listSettings.newGroup')}</option>
  </select>
</label>
