<script lang="ts">
  // List settings → Columns: name, sort, add and delete the columns of a board.
  import { lists, optionText, text, typeOf } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import type { List } from '../db/db'
  import { t } from '../i18n/i18n'
  import { DONE_COLUMN } from '../listtypes/arrange'
  import { addColumn, columnsOf, MAX_BOARD_COLUMNS } from '../listtypes/columns'
  import NameRows from './NameRows.svelte'

  let { list }: { list: List } = $props()

  const type = $derived(typeOf(list))
  const field = $derived(type.fields.find((f) => f.key === type.groupBy))
  const rows = $derived(columnsOf(list.columns).map(({ id }) => ({ id, label: id === DONE_COLUMN ? text(type.doneLabel ?? {}) : optionText(field, id), fixed: id === DONE_COLUMN })))

  const swap = (i: number, by: -1 | 1) =>
    lists.changeColumns(list.id, (now) => {
      const next = [...now]
      ;[next[i], next[i + by]] = [next[i + by], next[i]]
      return next
    })

  async function remove({ id, label }: { id: string; label: string }) {
    const ok = await confirmDialog({ title: t('columns.deleteTitle', { name: label }), message: t('columns.deleteMessage'), confirmLabel: t('columns.delete'), danger: true })
    if (ok) await lists.changeColumns(list.id, (now) => now.filter((c) => c.id !== id))
  }
</script>

<NameRows
  hint={t('columns.hint')}
  {rows}
  words={{ name: t('columns.name'), new: t('columns.new'), add: t('columns.add'), delete: (name) => t('columns.deleteColumn', { name }) }}
  canAdd={rows.length < MAX_BOARD_COLUMNS}
  canDelete={rows.length > 2}
  onrename={(id, name) => lists.changeColumns(list.id, (now) => now.map((c) => (c.id === id ? { ...c, name } : c)))}
  onmove={swap}
  ondelete={remove}
  onadd={(name) => lists.changeColumns(list.id, (now) => addColumn(now, name))}
/>
