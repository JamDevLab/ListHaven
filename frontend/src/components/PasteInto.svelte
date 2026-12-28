<script lang="ts">
  // Pasted lines for a list that exists; opened from its menu and by pasting several lines into the add field.
  import { tick, untrack } from 'svelte'
  import { db, suggestions, tasks, typeOf } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { offerUndo } from '../app/undo.svelte'
  import { LOCAL_USER } from '../db/db'
  import { t } from '../i18n/i18n'
  import { addPlanned } from '../import/plan'
  import type { Line, Pasted } from '../import/text'
  import { normalize } from '../listtypes/suggestions'
  import { quantityFromTitle } from '../settings/userSettings'
  import { buzz } from './haptic'
  import { markUserChange } from './motion'
  import PasteDialog from './PasteDialog.svelte'

  interface Props {
    listId: string
    text?: string
    /** Values every new entry gets. */
    own?: Record<string, unknown>
    onclose: () => void
    /** Called instead of `onclose` once the entries are in the list. */
    onadded?: () => void
  }
  let { listId, text = '', own, onclose, onadded = onclose }: Props = $props()

  const list = live(() => listId, (id) => db.lists.get(id), undefined)
  const type = $derived(typeOf(list.current))
  const items = live(() => listId, (id) => tasks.tasksOf(id), [])
  const open = $derived(new Set(items.current.filter((x) => !x.done && x.parentId === null).map((x) => normalize(x.title))))
  const quantities = live(() => 0, () => quantityFromTitle(db), true)
  const units = $derived(quantities.current ? type.fields.find((f) => f.key === 'unit')?.options : undefined)
  const kind = $derived(type.fields.find((f) => f.key === 'kind'))
  const value: Pasted = untrack(() => ({ text, choice: {} }))
  let saving = false

  async function add(lines: Line[]) {
    if (saving || !lines.length) return // a double click adds them once
    saving = true
    const undo = await addPlanned(db, listId, lines, LOCAL_USER, own, type.suggestions ? suggestions : undefined)
    await tasks.remindDue()
    if (lines.length <= 50) markUserChange() // more rows than that just show up
    buzz()
    onadded()
    await tick() // the message goes into the window that is open, and up to two are closing
    offerUndo(t('undo.pasted', { n: lines.length }), undo)
  }
</script>

<PasteDialog {value} {units} {kind} {open} action={t('add.submit')} needed {onclose} onsave={(_, lines) => add(lines)} />
