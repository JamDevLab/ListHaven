<script lang="ts">
  // Adds tasks to one list and stays open for the next one. Fields come from the list type.
  import { untrack, type Snippet } from 'svelte'
  import { IconArrowUp, IconChevronDown, IconChevronUp, IconStar, IconStarFilled } from '../icons/ui'
  import { db, suggestions, tasks, text, typeOf } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { t } from '../i18n/i18n'
  import { iconNamed, ICONS } from '../icons/icons'
  import { categoryFor, iconFor } from '../icons/iconFor'
  import { fieldsFor } from '../listtypes/listTypes'
  import { bestCompletion, normalize, oftenBought, type Suggestion } from '../listtypes/suggestions'
  import { quantityFromTitle } from '../settings/userSettings'
  import { parseLeadingQuantity } from '../listtypes/quantity'
  import DatePick from './DatePick.svelte'
  import Dialog from './Dialog.svelte'
  import FieldInput from './FieldInput.svelte'
  import PhotoPick from './PhotoPick.svelte'
  import { photoOf } from '../photos/photo'
  import PasteInto from './PasteInto.svelte'
  import { clipboardText, parseLines } from '../import/text'
  import IconPicker from './IconPicker.svelte'
  import SuggestionDialog from './SuggestionDialog.svelte'
  import TagPick from './TagPick.svelte'
  import { tagsOf, toggleTag } from '../lists/tags'
  import { account, accountState } from '../account/account.svelte'
  import { needReminders } from '../app/needReminders'
  import { offerUndo } from '../app/undo.svelte'
  import { IconCalendarDue, IconX } from '../icons/ui'
  import { LOCAL_USER } from '../db/db'
  import { mineOnly } from '../lists/mineOnly.svelte'
  import { membersOf } from '../lists/memberNames.svelte'
  import { settings } from '../settings/settings.svelte'
  import { isPast } from '../tasks/reminders'
  import { parseDue } from '../tasks/parseDue'
  import AssigneePick from './AssigneePick.svelte'
  import { dueLabel } from './format'
  import { buzz } from './haptic'
  import { rowFlip, tilePop, unfold } from './motion'

  interface Props {
    listId: string
    onclose: () => void
    /** Prefilled values (share window, widget). */
    initial?: { title: string; note: string; link?: string; dueDate?: string }
    /** Called after a task was added; without it the dialog stays open for the next one. */
    onadded?: () => void
    /** Shown above the title. */
    children?: Snippet
  }
  let { listId, onclose, initial, onadded, children }: Props = $props()

  const list = live(() => listId, (id) => db.lists.get(id), undefined)
  const type = $derived(typeOf(list.current))
  const fields = $derived(list.current ? fieldsFor(type, list.current) : [])

  let title = $state(untrack(() => initial?.title ?? ''))
  let icon = $state<string>()
  let starred = $state(false)
  /** In a list that shows only my tasks a new one is mine, or it would not show. */
  const mine = () => (mineOnly.has(listId) ? { assignee: LOCAL_USER } : {})
  let attrs = $state<Record<string, unknown>>(untrack(() => ({ ...mine(), ...(initial?.link && { link: initial.link }) })))
  let dueDate = $state(untrack(() => initial?.dueDate ?? ''))
  let dueTime = $state('')
  let rrule = $state<string>()
  let note = $state(untrack(() => initial?.note ?? ''))
  let more = $state(untrack(() => !!(initial?.note || initial?.link || initial?.dueDate))) // what was filled in is shown
  let tall = $state(untrack(() => more)) // as `more`, but until its fields have folded away
  let picking = $state(false)

  // Closing asks when something was entered; what the dialog was opened with does not count.
  const entered = (name = title) => JSON.stringify([name.trim(), icon, starred, attrs, dueDate, dueTime, rrule, note.trim()])
  let untouched = untrack(() => entered())

  // "Zahnarzt morgen 16 Uhr": the date in the title, unless one was picked or the found one was turned down.
  let refused = $state('')
  const parsed = $derived(type.suggestions || dueDate ? null : parseDue(title, new Date()))
  /** A day that is over is no due date; of "today 8 am" in the afternoon the day stays. */
  const spoken = $derived(!parsed || parsed.found === refused || isPast(parsed.date) ? null : isPast(parsed.date, parsed.time) ? { ...parsed, time: undefined } : parsed)

  const photosOn = $derived(list.current?.photos !== false)
  const membersByList = membersOf(() => [listId])
  const members = $derived(membersByList.current.get(listId) ?? [])
  $effect(() => {
    if ((list.current?.memberCount ?? 1) > 1 && accountState().kind === 'signedIn') void account.members(listId)
  })

  // Shopping lists: complete the name from the list's own history, and offer often bought items.
  const remembered = live(() => listId, (id) => suggestions.forList(id), [] as Suggestion[])
  const onList = live(() => listId, (id) => tasks.tasksOf(id), [])
  const withSuggestions = $derived(!!type.suggestions)
  $effect(() => {
    if (withSuggestions) suggestions.ensureFilled(listId)
  })
  const categories = $derived(fields.find((f) => f.key === 'category')?.options ?? [])
  /** Icon and category of a name: what the list remembers, else what the words in it say. */
  function guess(name: string, all: Suggestion[]): { icon?: string; category?: string } {
    const names = [name, parseLeadingQuantity(name, fields.find((f) => f.key === 'unit')?.options ?? []).title].map(normalize)
    const known = all.find((s) => names.includes(normalize(s.name)))
    const category = [known?.category, categoryFor(name, categories)].find((c) => c && categories.includes(c))
    return { icon: known?.icon, category }
  }
  const guessed = $derived(guess(title, remembered.current))
  const autoIcon = $derived(guessed.icon ?? iconFor(title))
  const Icon = $derived(iconNamed(icon ?? autoIcon) ?? ICONS.basket)
  // `category` is a key of attrs once it was chosen or cleared by hand.
  const valueOf = (key: string) => (key === 'category' && !('category' in attrs) ? guessed.category : attrs[key])

  const completion = $derived(withSuggestions ? bestCompletion(remembered.current, title, Date.now()) : undefined)
  const rest = $derived(completion ? completion.name.slice(title.trimStart().length) : '')
  const chips = $derived(
    withSuggestions && !title.trim()
      ? oftenBought(remembered.current, new Set(onList.current.filter((x) => !x.done && x.parentId === null).map((x) => normalize(x.title))), Date.now())
      : [],
  )
  /** Name of an item that is already open on the list: nothing was added. */
  let already = $state('')

  /** Takes the suggestion as the title and prefills what it remembers. */
  function accept() {
    // Copy first: setting the title makes `completion` undefined (nothing left to complete).
    const s = completion
    if (!s) return
    title = s.name
    attrs = { ...attrs, ...(s.quantity !== undefined && { quantity: s.quantity }), ...(s.unit && { unit: s.unit }), ...(s.category && { category: s.category }) }
    if (s.icon) icon = s.icon
  }

  function keydown(e: KeyboardEvent) {
    if (!completion) return
    const el = e.currentTarget as HTMLInputElement
    const atEnd = el.selectionStart === el.value.length && el.selectionEnd === el.value.length
    // Enter is left alone: it adds what is typed, as typed.
    if ((e.key === 'Tab' && !e.shiftKey) || (e.key === 'ArrowRight' && atEnd)) {
      e.preventDefault()
      accept()
    }
  }

  /** Says that it worked: the list is hidden behind the dialog, on phones all of it. */
  function added(name: string, undo: () => Promise<unknown>) {
    buzz()
    offerUndo(t('undo.added', { title: name }), async () => void (await undo()))
  }

  /** Adds an item; on a shopping list an item with the same name is reopened (done) or reported (open). Returns the task id, or null. */
  async function addItem(name: string, chosen: Record<string, unknown>, iconName: string | undefined, extra: object = {}): Promise<string | null> {
    // Read here: a fast typist submits before the live query of a just opened dialog has answered.
    const auto = guess(name, withSuggestions ? await suggestions.forList(listId) : [])
    const values = Object.fromEntries(Object.entries({ category: auto.category, ...chosen }).filter(([, v]) => v !== undefined))
    const dup = withSuggestions ? await tasks.duplicateOf(listId, name) : undefined
    if (dup && !dup.done) {
      already = dup.title
      return null
    }
    if (dup) {
      // What was only guessed does not replace what the item has.
      await tasks.reopen(dup.id, { ...values, ...(dup.attrs.category !== undefined && !chosen.category && { category: dup.attrs.category }) })
      if (iconName) await tasks.update(dup.id, { icon: iconName })
      added(dup.title, () => tasks.setDone(dup.id, true))
      return dup.id
    }
    const task = await tasks.add(listId, { title: name, attrs: values, ...((iconName ?? auto.icon) && { icon: iconName ?? auto.icon }), ...extra }, { at: list.current?.addToTop ? 'top' : 'bottom' })
    added(name, () => tasks.remove(task.id))
    return task.id
  }

  async function addChip(s: Suggestion) {
    const { quantity, unit, category } = s
    await addItem(s.name, { ...(quantity !== undefined && { quantity }), ...(unit && { unit }), ...(category && { category }), ...(members.length > 1 && mine()) }, s.icon)
  }

  // A long press (or the Delete key) on a chip opens it to edit or forget; the click that ends the press adds nothing.
  let pressTimer: ReturnType<typeof setTimeout> | undefined
  let longPressed = false
  let editing = $state<Suggestion | null>(null)
  const pressStart = (s: Suggestion) => {
    longPressed = false
    pressTimer = setTimeout(() => ((longPressed = true), (editing = s)), 600)
  }

  /** Text of several lines, opened in a window of its own instead of being joined into one title. */
  let pasting = $state<string | null>(null)
  function paste(e: ClipboardEvent) {
    const lines = clipboardText(e.clipboardData)
    if (parseLines(lines).length < 2) return
    e.preventDefault()
    pasting = lines
  }

  /** In a collection a photo needs no title. */
  const photoAlone = () => !!type.photoTiles && photosOn && !!attrs.photo

  let saving: Promise<unknown> = Promise.resolve()
  function submit(e: SubmitEvent) {
    e.preventDefault()
    const entry = title
    const said = spoken
    if (!((said?.title ?? entry.trim()) || photoAlone()) || !list.current) return
    // Emptied before anything is saved: what is typed right after Enter is the next task.
    title = ''
    // One after the other: a second Enter waits, so the order stays and it does not get the date of the first.
    saving = saving.catch(() => {}).then(() => save(entry, said))
  }
  async function save(entry: string, said: typeof spoken) {
    if (!list.current) return
    const due = said ?? { title: entry.trim(), date: dueDate, time: dueTime, rrule }
    let name = due.title || (photoAlone() ? t('photo.title') : '')
    if (!name) return // a second Enter: the photo went with the first
    // The list, and with it the type, can change while typing (share window): values of the other type stay out.
    const typed = Object.fromEntries(Object.entries(attrs).filter(([key]) => [...type.fields, ...fields].some((f) => f.key === key)))
    const chosenTags = tagsOf({ attrs }, list.current.tags).map((x) => x.id)
    if (chosenTags.length) typed.tags = chosenTags
    if (members.length > 1 && attrs.assignee) typed.assignee = attrs.assignee
    if (attrs.photo && photosOn) typed.photo = $state.snapshot(attrs.photo) // the database cannot store Svelte's proxy
    let id: string | null = null
    try {
      // Shopping: "1/2 kg Mehl" fills quantity and unit unless they were set in the form.
      if (fields.some((f) => f.key === 'quantity') && typed.quantity === undefined && (await quantityFromTitle(db))) {
        const units = fields.find((f) => f.key === 'unit')?.options ?? []
        const parsed = parseLeadingQuantity(name, units)
        name = parsed.title
        if (parsed.quantity !== undefined) typed.quantity = parsed.quantity
        if (parsed.unit && typed.unit === undefined) typed.unit = parsed.unit
      }
      id = await addItem(name, typed, icon, {
        ...(note.trim() && { note: note.trim() }),
        ...(due.date && { dueDate: due.date, ...(due.time && { dueTime: due.time }), ...('rrule' in due && due.rrule && { rrule: due.rrule }) }),
      })
    } finally {
      if (id === null && !title) title = entry
    }
    if (id === null) return
    attrs.photo = undefined
    if (said) void needReminders()
    if (starred) await tasks.setStar(id, true)
    if (onadded) return onadded()
    if (settings.addStaysOpen === 'off') return onclose()
    note = dueDate = dueTime = ''
    icon = rrule = undefined
    starred = false
    attrs = mine()
    refused = ''
    untouched = entered('')
    document.getElementById('add-title')?.focus()
  }
</script>

{#snippet photo()}
  {#if photosOn}<PhotoPick large={type.photoTiles} photo={photoOf({ attrs })} {listId} {title} onchange={(p) => (attrs.photo = p)} />{/if}
{/snippet}

<Dialog title="{text(type.labels.newTask)} · {list.current?.name ?? ''}" {onclose} unsaved={() => entered() !== untouched} {tall}>
  <form onsubmit={submit}>
    {@render children?.()}
    <div class="title">
      {#if type.icons}
        <button type="button" class="tool" aria-label={t('add.icon')} onclick={() => (picking = true)}><Icon size={22} /></button>
      {/if}
      <div class="input">
        <!-- The grey rest of the word sits under the input; the typed part is transparent so both line up. -->
        <div class="ghost" aria-hidden="true">
          <span class="typed">{title}</span>{#if rest}<span class="rest" role="presentation" onpointerdown={(e) => (e.preventDefault(), accept())}>{rest}</span>{/if}
        </div>
        <input
          id="add-title"
          aria-label={text(type.labels.newTask)}
          aria-autocomplete={withSuggestions ? 'inline' : undefined}
          aria-describedby={completion ? 'add-completion' : undefined}
          placeholder={text(type.labels.newTask)}
          autocomplete="off"
          data-autofocus
          bind:value={title}
          oninput={() => (already = '')}
          onkeydown={keydown}
          onpaste={paste}
        />
        <span id="add-completion" class="sr" role="status">{completion ? t('add.completion', { name: completion.name }) : ''}</span>
      </div>
      <button
        type="button"
        class="tool"
        aria-pressed={starred}
        aria-label={t('add.star')}
        onclick={() => (starred = !starred)}
      >
        {#if starred}<IconStarFilled size={22} />{:else}<IconStar size={22} />{/if}
      </button>
      <button type="submit" class="send" aria-label={t('add.submit')}><IconArrowUp size={22} /></button>
    </div>

    {#if type.photoTiles}{@render photo()}{/if}

    {#if spoken}
      <div class="spoken" transition:unfold>
        <IconCalendarDue size={16} /><span role="status">{dueLabel(spoken.date, spoken.time).text}</span>
        <button type="button" class="tool" aria-label={t('add.noDate')} title={t('add.noDate')} onclick={() => (refused = spoken.found)}><IconX size={16} /></button>
      </div>
    {/if}
    {#if already}<p class="already" role="status" transition:unfold>{t('add.onList', { name: already })}</p>{/if}

    {#if chips.length}
      <div class="chips" role="group" aria-label={t('add.often')}>
        <span class="label">{t('add.often')}</span>
        {#each chips as s (s.id)}
          <button
            type="button"
            class="chip"
            title={t('add.chipHold')}
            in:tilePop
            out:tilePop
            animate:rowFlip
            onpointerdown={() => pressStart(s)}
            onpointerup={() => clearTimeout(pressTimer)}
            onpointerleave={() => clearTimeout(pressTimer)}
            oncontextmenu={(e) => e.preventDefault()}
            onkeydown={(e) => e.key === 'Delete' && (editing = s)}
            onclick={() => (longPressed ? (longPressed = false) : addChip(s))}
          >
            {s.name}
          </button>
        {/each}
      </div>
    {/if}

    <div class="fields">
      {#each fields.filter((f) => f.quickAdd) as field (field.key)}
        <FieldInput {field} value={valueOf(field.key)} onchange={(v) => (attrs[field.key] = v ?? (withSuggestions && field.key === 'category' ? '' : undefined))} />
      {/each}
      {#if list.current?.tags?.length}
        <TagPick tags={list.current.tags} chosen={tagsOf({ attrs }, list.current.tags).map((x) => x.id)} label={t('tags.title')} ontoggle={(id) => (attrs.tags = toggleTag(attrs.tags, id))} />
      {/if}
    </div>

    <button type="button" class="more" aria-expanded={more} onclick={() => (more = !more)}>
      {t('add.more')}
      {#if more}<IconChevronUp size={16} />{:else}<IconChevronDown size={16} />{/if}
    </button>

    {#if more}
      <div class="fields" transition:unfold onintrostart={() => (tall = true)} onoutroend={() => (tall = false)}>
        {#each fields.filter((f) => !f.quickAdd) as field (field.key)}
          <FieldInput {field} value={valueOf(field.key)} onchange={(v) => (attrs[field.key] = v)} />
        {/each}
        <DatePick quick when={{ date: dueDate, time: dueTime, rrule }} onchange={(to) => ({ date: dueDate, time: dueTime, rrule } = to)} />
        {#if members.length > 1}
          <AssigneePick {members} {listId} value={attrs.assignee as string | undefined} onchange={(who) => (attrs.assignee = who)} />
        {/if}
        <label>
          <span>{t('field.note')}</span>
          <textarea rows="3" bind:value={note}></textarea>
        </label>
        {#if !type.photoTiles}{@render photo()}{/if}
      </div>
    {/if}
  </form>
</Dialog>

{#if pasting !== null}
  <PasteInto {listId} text={pasting} own={members.length > 1 ? mine() : {}} onclose={() => (pasting = null)} onadded={onadded ?? onclose} />
{/if}
{#if editing}<SuggestionDialog suggestion={editing} {type} onclose={() => (editing = null)} />{/if}
{#if picking}
  <IconPicker
    auto={autoIcon}
    selected={icon}
    onpick={(name) => {
      icon = name
      picking = false
    }}
    onclose={() => (picking = false)}
  />
{/if}

<style>
  form,
  .fields {
    display: flex;
    flex-direction: column;
    gap: 12px;
  }
  .fields:empty {
    display: none;
  }
  .title {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 0 6px;
    height: 48px;
    border-radius: 10px;
    background: var(--bg);
  }
  .title:focus-within {
    outline: 2px solid var(--accent);
  }
  .input {
    position: relative;
    flex: 1;
    min-width: 0;
    height: 100%;
  }
  .title input,
  .ghost {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    margin: 0;
    padding: 0;
    border: 0;
    outline: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 16px;
  }
  .ghost {
    display: flex;
    align-items: center;
    overflow: hidden;
    white-space: pre;
    pointer-events: none;
    z-index: 1;
    color: var(--muted);
  }
  .typed {
    visibility: hidden;
  }
  .rest {
    pointer-events: auto;
    cursor: pointer;
    opacity: 0.7;
  }
  .sr {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .spoken {
    display: flex;
    align-items: center;
    gap: 6px;
    align-self: flex-start;
    padding-left: 12px;
    border-radius: 999px;
    background: color-mix(in srgb, var(--accent) 18%, var(--surface));
  }
  .spoken span {
    font-size: 14px;
    color: var(--ink);
  }
  .already {
    margin: 0;
    font-size: 13px;
    color: var(--danger);
  }
  .chips {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 6px;
  }
  .chips .label {
    font-size: 12px;
    color: var(--muted);
    margin-right: 2px;
  }
  .chip {
    padding: 6px 12px;
    border: 1px solid var(--line);
    border-radius: 999px;
    background: var(--tile);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
    touch-action: manipulation;
    user-select: none;
  }
  @media (hover: hover) {
    .chip:hover {
      background: var(--hover);
    }
  }
  .tool,
  .send {
    display: grid;
    place-items: center;
    flex: none;
    width: 36px;
    height: 36px;
    border: 0;
    border-radius: 50%;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    .tool:hover {
      background: var(--hover);
      color: var(--ink);
    }
  }
  .tool[aria-pressed='true'] {
    color: var(--accent);
  }
  .send {
    background: var(--accent);
    color: var(--on-accent);
  }
  .more {
    align-self: flex-start;
    display: flex;
    align-items: center;
    gap: 4px;
    padding: 4px 0;
    border: 0;
    background: none;
    color: var(--accent);
    cursor: pointer;
  }
  label {
    display: flex;
    flex-direction: column;
    gap: 4px;
  }
  span {
    font-size: 12px;
    color: var(--muted);
  }
  textarea {
    padding: 0 10px;
    height: 36px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
  }
  textarea {
    height: auto;
    padding: 8px 10px;
    resize: vertical;
  }
</style>
