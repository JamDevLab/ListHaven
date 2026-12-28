<script lang="ts">
  // Details of one task: own page on mobile, centered window on desktop. Every change is saved at once.
  import { IconArrowUp, IconBraces, IconCamera, IconFolderSymlink, IconLink, IconNote, IconStar, IconStarFilled, IconTag, IconTrash, IconUser } from '../icons/ui'
  import { account, accountState, mayEditJson } from '../account/account.svelte'
  import { deleteTask, setDone } from '../app/undo.svelte'
  import { db, lists, route, tasks, text, typeOf, ui } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { language, t } from '../i18n/i18n'
  import { ICONS, itemIcon } from '../icons/icons'
  import { iconFor } from '../icons/iconFor'
  import { fieldsFor } from '../listtypes/listTypes'
  import { groupOf } from '../listtypes/arrange'
  import type { TaskChanges } from '../tasks/taskStore'
  import Dialog from './Dialog.svelte'
  import DatePick from './DatePick.svelte'
  import FieldInput from './FieldInput.svelte'
  import JsonDialog from './JsonDialog.svelte'
  import PhotoPick from './PhotoPick.svelte'
  import { photoOf } from '../photos/photo'
  import IconPicker from './IconPicker.svelte'
  import TagPick from './TagPick.svelte'
  import { membersOf, nameIn } from '../lists/memberNames.svelte'
  import AssigneePick from './AssigneePick.svelte'
  import { tagsOf, toggleTag } from '../lists/tags'
  import MoveDialog from './MoveDialog.svelte'
  import PostponeDialog from './PostponeDialog.svelte'
  import Subtasks from './Subtasks.svelte'
  import { assigneeOf, defaultRemindAt, dueAt, fromTimestamp, toTimestamp } from '../tasks/reminders'
  import { settings } from '../settings/settings.svelte'

  let { taskId }: { taskId: string } = $props()

  // null = does not exist, undefined = still loading
  const found = live(() => taskId, async (id) => (await db.tasks.get(id)) ?? null, undefined)
  const task = $derived(found.current)
  const list = live(() => task?.listId, async (id) => (id ? await db.lists.get(id) : undefined), undefined)
  const starred = live(() => taskId, async (id) => (await tasks.starredIds()).includes(id), false)
  /** My reminder and whether it is the due date, read together: a tick of a repeating task moves both. */
  const reminder = live(
    () => taskId,
    async (id) => {
      const at = (await tasks.reminders()).find((r) => r.taskId === id)?.remindAt ?? null
      const found = await db.tasks.get(id)
      return { at, own: at !== null && !!found && at !== dueAt(found) }
    },
    { at: null as number | null, own: false },
  )
  const editable = live(() => task?.listId, async (id) => (id ? await lists.canEdit(id) : true), true)
  const parent = live(() => task?.parentId, async (id) => (id ? ((await db.tasks.get(id)) ?? null) : null), null)

  $effect(() => {
    if (task === null || task?.deleted) route.closeTask()
  })

  // Names only in shared lists, from the member list the server gives (kept on the device for offline use).
  const shared = $derived((list.current?.memberCount ?? 1) > 1)
  const membersByList = membersOf(() => (shared && task ? [task.listId] : []))
  const members = $derived(membersByList.current.get(task?.listId ?? '') ?? [])
  $effect(() => {
    if (shared && task && accountState().kind === 'signedIn') void account.members(task.listId) // refresh on open
  })
  // The stored values are full timestamps; show the time too.
  const day = (iso?: string) =>
    iso ? new Date(iso).toLocaleString(language, { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
  const line = (key: string, iso: string, userId?: string) => {
    const name = shared ? nameIn(members, userId) : undefined
    return name ? t(`detail.${key}By`, { name, date: day(iso) }) : t(`detail.${key}On`, { date: day(iso) })
  }
  const history = $derived(
    task ? [task.createdAt && line('created', task.createdAt, task.createdBy), task.rrule && task.lastDoneAt && line('lastDone', task.lastDoneAt, task.lastDoneBy), task.done && task.doneAt && line('done', task.doneAt, task.doneBy)].filter(Boolean) : [],
  )

  const type = $derived(typeOf(list.current))
  const fields = $derived(list.current ? fieldsFor(type, list.current) : [])
  /** The category of a shopping item can come from its name; '' keeps it from being guessed again. */
  const guessed = (key: string) => !!type.suggestions && key === type.groupBy
  let picking = $state(false)
  let moving = $state(false)
  let showJson = $state(false)
  let typed = $state(false) // a subtask that is not added yet

  const save = (changes: TaskChanges) => tasks.update(taskId, changes)

  function setAttr(key: string, value: unknown) {
    const attrs = { ...task?.attrs, [key]: value }
    if (value === undefined) delete attrs[key]
    save({ attrs })
  }

  function setTitle(input: HTMLTextAreaElement) {
    const title = input.value.replace(/\s+/g, ' ').trim()
    if (title) save({ title })
    input.value = title || (task?.title ?? '') // a task needs a title
  }

  async function toggleDone() {
    const done = !task!.done
    await setDone(taskId, task!.title, done)
    if (done && !typed) route.closeTask()
  }

  async function remove() {
    if (await deleteTask(taskId)) route.closeTask()
  }

  const Icon = $derived(task ? itemIcon(task) : ICONS.basket)
</script>

{#if task && !task.deleted}
  <Dialog page center width={640} title={list.current?.name ?? ''} onclose={() => route.closeTask()} unsaved={() => typed}>
    {#snippet actions()}
      {#if settings.developer === 'on'}
        <button class="icon" aria-label={t('developer.json')} title={t('developer.json')} onclick={() => (showJson = true)}><IconBraces size={20} /></button>
      {/if}
      <button class="icon" aria-pressed={starred.current} aria-label={t('detail.star')} onclick={() => tasks.setStar(taskId, !starred.current)}>
        {#if starred.current}<IconStarFilled size={20} />{:else}<IconStar size={20} />{/if}
      </button>
      {#if editable.current}
        <button class="icon" aria-label={t('move.action')} title={t('move.action')} onclick={() => (moving = true)}><IconFolderSymlink size={20} /></button>
        <button class="icon" aria-label={t('detail.delete')} onclick={remove}><IconTrash size={20} /></button>
      {/if}
    {/snippet}

    <div class="stack">
      {#if parent.current}
        <button type="button" class="up" onclick={() => route.openTask(parent.current!.id)}><IconArrowUp size={14} />{parent.current.title}</button>
      {/if}
      <!-- Outside the fieldset: a viewer may open the photo. -->
      {#snippet photo()}
        {#if (editable.current && list.current?.photos !== false) || photoOf(task)}
          <div class="row photo">{#if !typeOf(list.current).photoTiles}<IconCamera size={22} />{/if}<PhotoPick large={typeOf(list.current).photoTiles} photo={photoOf(task)} listId={task.listId} title={task.title} readOnly={!editable.current} canAdd={list.current?.photos !== false} onchange={(p) => setAttr('photo', p)} /></div>
        {/if}
      {/snippet}
      {#if typeOf(list.current).photoTiles}{@render photo()}{/if}
      <fieldset class="ro" disabled={!editable.current}>
      <div class="title">
        {#if list.current && typeOf(list.current).icons}
          <button type="button" class="pick" aria-label={t('add.icon')} onclick={() => (picking = true)}><Icon size={22} /></button>
        {/if}
        <textarea rows="1" class={{ done: task.done }} aria-label={t('detail.title')} value={task.title} onchange={(e) => setTitle(e.currentTarget)} onkeydown={(e) => e.key === 'Enter' && (e.preventDefault(), e.currentTarget.blur())}></textarea>
      </div>

      <div class="row">
        <IconNote size={22} />
        <textarea rows="1" aria-label={t('field.note')} placeholder={t('detail.subtaskNote')} value={task.note ?? ''} onchange={(e) => save({ note: e.currentTarget.value.trim() || undefined })}></textarea>
      </div>

      <DatePick when={{ date: task.dueDate ?? '', time: task.dueTime ?? '', rrule: task.rrule }} onchange={(to) => save({ dueDate: to.date || undefined, dueTime: to.time || undefined, rrule: to.rrule })} />

      {#if members.length > 1}
        <AssigneePick {members} listId={task.listId} value={assigneeOf(task)} onchange={(who) => tasks.assign(taskId, who)} />
      {/if}

      {#each fields as field (field.key)}
        <div class={field.kind === 'link' ? 'row link' : undefined}>
          {#if field.kind === 'link'}<IconLink size={22} />{/if}
          <FieldInput {field} canOpen value={guessed(field.key) ? groupOf(task, type) : task.attrs[field.key]} onchange={(v) => setAttr(field.key, v ?? (guessed(field.key) ? '' : undefined))} />
        </div>
      {/each}
      {#if list.current?.tags?.length}
        <div class="row tags">
          <IconTag size={22} />
          <TagPick tags={list.current.tags} chosen={tagsOf(task, list.current.tags).map((x) => x.id)} label={t('tags.title')} ontoggle={(id) => setAttr('tags', toggleTag(task.attrs.tags, id))} />
        </div>
      {/if}
      </fieldset>
      {#if !typeOf(list.current).photoTiles}{@render photo()}{/if}

      <!-- The due date is the reminder. Only another one shows here: from an older version, or a viewer's own (outside the fieldset). -->
      {#if !editable.current || reminder.current.own}
        <DatePick
          reminder
          when={reminder.current.at === null ? { date: '', time: '' } : fromTimestamp(reminder.current.at)}
          start={fromTimestamp(reminder.current.at ?? defaultRemindAt(task))}
          onchange={(to) => tasks.setReminder(taskId, to.date ? toTimestamp(to.date, to.time || '09:00') : null)}
        />
      {/if}

      {#if task.parentId === null}<Subtasks {task} editable={editable.current} bind:typed />{/if}
      {#if history.length}<p class="history">{history.join(' · ')}</p>{/if}
    </div>
    {#snippet footer()}
      {#if editable.current}
        <div class="finish"><button type="button" onclick={toggleDone}>{t(task.done ? 'detail.markOpen' : 'detail.markDone')}</button></div>
      {/if}
    {/snippet}
  </Dialog>

  <!-- In here, so that it opens after the details and on top of them. -->
  {#if ui.postpone === taskId}<PostponeDialog {taskId} />{/if}
  {#if showJson}<JsonDialog {task} readOnly={!editable.current || !mayEditJson()} onclose={() => (showJson = false)} />{/if}
  {#if moving}
    <MoveDialog
      taskIds={[taskId]}
      from={task.listId}
      onclose={() => (moving = false)}
      onmoved={() => {
        moving = false
        route.closeTask()
      }}
    />
  {/if}
  {#if picking}
    <IconPicker
      auto={iconFor(task.title)}
      selected={task.icon}
      onpick={(icon) => {
        save({ icon })
        picking = false
      }}
      onclose={() => (picking = false)}
    />
  {/if}
{/if}

<style>
  fieldset.ro {
    display: contents; /* only here to disable everything inside */
    border: 0;
  }
  .stack {
    display: flex;
    flex-direction: column;
    gap: 8px;
  }
  textarea {
    flex: 1;
    min-width: 0;
    field-sizing: content; /* as high as its text */
    padding: 11px 0;
    border: 0;
    border-radius: 0;
    background: none;
    color: var(--ink);
    font: inherit;
    font-size: 15px;
    line-height: 22px;
    resize: none;
  }
  textarea:focus-visible,
  .link :global(input:focus-visible) {
    outline: 0;
    box-shadow: 0 2px 0 -1px var(--accent);
  }
  .title {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 22px;
  }
  .title textarea {
    padding: 6px 0;
    font: 600 22px/30px var(--font-display);
  }
  .title .done {
    color: var(--muted);
    text-decoration: line-through;
  }
  .pick {
    display: grid;
    place-items: center;
    flex: none;
    width: 44px;
    height: 44px;
    border: 0;
    border-radius: 10px;
    background: var(--tile);
    color: var(--ink);
    cursor: pointer;
  }
  .row {
    display: flex;
    gap: 14px;
    color: var(--muted);
  }
  .row > :global(svg) {
    flex: none;
    margin-top: 11px;
  }
  .row > :global(label) {
    flex: 1;
    min-width: 0;
  }
  .row.tags,
  .row.photo {
    align-items: center;
  }
  .row.tags > :global(svg),
  .row.photo > :global(svg) {
    margin-top: 0;
  }
  /* The icon says what the line is; the name stays for screen readers. */
  .row > :global(label > span:first-child) {
    position: absolute;
    width: 1px;
    height: 1px;
    overflow: hidden;
    clip-path: inset(50%);
  }
  .row > :global(label select),
  .link :global(input) {
    height: 44px;
    padding: 0;
    border: 0;
    border-radius: 0;
    background: var(--surface);
    font-size: 15px;
  }
  .history {
    margin: 8px 0 0;
    font-size: 12px;
    color: var(--muted);
  }
  .finish {
    display: flex;
    justify-content: flex-end;
  }
  .finish button {
    height: 44px;
    padding: 0 22px;
    border: 0;
    border-radius: 22px;
    background: var(--accent);
    color: var(--on-accent);
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .up {
    align-self: flex-start;
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 0;
    border: 0;
    background: none;
    font: inherit;
    font-size: 13px;
    color: var(--muted);
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    .up:hover {
      text-decoration: underline;
    }
  }
</style>
