<script lang="ts">
  // List settings → Categories: name, sort, add and delete the categories of a shopping list.
  import { lists, optionText, typeOf } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import type { List } from '../db/db'
  import { t } from '../i18n/i18n'
  import { orderedOptions } from '../listtypes/arrange'
  import { addCategory, categoriesOf } from '../listtypes/categories'
  import NameRows from './NameRows.svelte'

  let { list }: { list: List } = $props()

  const type = $derived(typeOf(list))
  const field = $derived(type.fields.find((f) => f.key === type.groupBy))
  const order = $derived(orderedOptions(categoriesOf(list.categories).map((c) => c.id), list.categoryOrder))
  const rows = $derived(order.map((id) => ({ id, label: optionText(field, id) })))

  function swap(i: number, by: -1 | 1) {
    const next = [...order]
    ;[next[i], next[i + by]] = [next[i + by], next[i]]
    lists.setCategoryOrder(list.id, next)
  }

  async function remove({ id, label }: { id: string; label: string }) {
    const ok = await confirmDialog({ title: t('categories.deleteTitle', { name: label }), message: t('categories.deleteMessage'), confirmLabel: t('categories.delete'), danger: true })
    if (ok) await lists.changeCategories(list.id, (now) => now.filter((c) => c.id !== id))
  }
</script>

<NameRows
  hint={t('listSettings.categoryOrderHint')}
  {rows}
  words={{ name: t('categories.name'), new: t('categories.new'), add: t('categories.add'), delete: (name) => t('categories.deleteCategory', { name }) }}
  onrename={(id, name) => lists.changeCategories(list.id, (now) => now.map((c) => (c.id === id ? { ...c, name } : c)))}
  onmove={swap}
  ondelete={remove}
  onadd={(name) => lists.changeCategories(list.id, (now) => addCategory(now, name))}
/>
