<script lang="ts">
  // Edit one remembered item of a shopping list; every field is saved the moment it changes.
  import { untrack } from 'svelte'
  import { suggestions } from '../app/app.svelte'
  import { confirmDialog } from '../app/ask.svelte'
  import { t } from '../i18n/i18n'
  import { iconFor } from '../icons/iconFor'
  import { itemIcon } from '../icons/icons'
  import type { ListType } from '../listtypes/listTypes'
  import type { Suggestion } from '../listtypes/suggestions'
  import type { SuggestionChanges } from '../tasks/suggestionStore'
  import Dialog from './Dialog.svelte'
  import FieldInput from './FieldInput.svelte'
  import IconPicker from './IconPicker.svelte'

  let { suggestion, type, onclose }: { suggestion: Suggestion; type: ListType; onclose: () => void } = $props()

  let s = $state(untrack(() => ({ ...suggestion })))
  let picking = $state(false)
  const Icon = $derived(itemIcon({ title: s.name, icon: s.icon }))

  // A new name can give the suggestion a new id, so the next change waits for it.
  let id = untrack(() => Promise.resolve(suggestion.id))
  function save(changes: SuggestionChanges) {
    s = { ...s, ...changes }
    id = id.then((now) => suggestions.edit(now, changes))
  }

  async function forget() {
    if (!(await confirmDialog({ title: t('add.forgetTitle', { name: s.name }), message: t('add.forgetMessage'), confirmLabel: t('add.forget'), danger: true }))) return
    await suggestions.forget(await id)
    onclose()
  }
</script>

<Dialog title={t('suggestion.title')} {onclose} width={400} float>
  <div class="form">
    <div class="name">
      <button type="button" class="icon" aria-label={t('add.icon')} onclick={() => (picking = true)}><Icon size={22} /></button>
      <input
        aria-label={t('suggestion.name')}
        value={s.name}
        autocomplete="off"
        onchange={(e) => {
          const name = e.currentTarget.value.trim()
          if (name) save({ name })
          else e.currentTarget.value = s.name
        }}
      />
    </div>
    <small>{t('suggestion.hint')}</small>
    {#each type.fields as field (field.key)}
      <FieldInput {field} value={s[field.key as 'quantity' | 'unit' | 'category']} onchange={(v) => save({ [field.key]: v })} />
    {/each}
    <button type="button" class="forget" onclick={forget}>{t('add.forget')}</button>
  </div>
</Dialog>
{#if picking}
  <IconPicker
    auto={iconFor(s.name)}
    selected={s.icon}
    onpick={(icon) => {
      save({ icon })
      picking = false
    }}
    onclose={() => (picking = false)}
  />
{/if}

<style>
  .form {
    display: grid;
    gap: 14px;
  }
  .name {
    display: flex;
    gap: 8px;
  }
  input {
    flex: 1;
    min-width: 0;
    height: 44px;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--tile);
    font: inherit;
    font-size: 16px;
    color: var(--ink);
  }
  small {
    font-size: 12px;
    color: var(--muted);
  }
  .icon {
    flex: none;
    display: grid;
    place-items: center;
    width: 44px;
    height: 44px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--tile);
    color: var(--ink);
    cursor: pointer;
  }
  .forget {
    justify-self: start;
    padding: 8px 14px;
    border: 1px solid var(--danger);
    border-radius: 10px;
    background: none;
    color: var(--danger);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
</style>
