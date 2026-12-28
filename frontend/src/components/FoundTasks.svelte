<script lang="ts">
  // Task rows from several lists; each row names its list (and its task, for a subtask).
  import type { Attachment } from 'svelte/attachments'
  import { db, tasks } from '../app/app.svelte'
  import { live } from '../app/live.svelte'
  import { canEdit, listName, type ListEntry } from '../lists/listStore'
  import { membersOf } from '../lists/memberNames.svelte'
  import type { Task } from '../tasks/task'
  import { receive, rowFlip, send } from './motion'
  import TaskRow from './TaskRow.svelte'

  let { found, entries, drag }: { found: Task[]; entries: ListEntry[]; /** Makes a row draggable. */ drag?: (id: string) => Attachment<HTMLElement> } = $props()

  const byId = $derived(new Map(entries.map((e) => [e.list.id, e])))
  const starredIds = live(() => 0, () => tasks.starredIds(), [])
  const starred = $derived(new Set(starredIds.current))
  const members = membersOf(() => [...byId.keys()])
  const parents = live(
    () => found.flatMap((x) => x.parentId ?? []),
    async (ids) => new Map((await db.tasks.bulkGet(ids)).flatMap((p) => (p ? [[p.id, p.title] as const] : []))),
    new Map<string, string>(),
  )
  const place = (task: Task) => [listName(byId.get(task.listId)), parents.current.get(task.parentId ?? '')].filter(Boolean).join(' › ')
</script>

<ul>
  {#each found as task (task.id)}
    <li {@attach canEdit(byId.get(task.listId)?.member) && drag?.(task.id)} animate:rowFlip in:receive={{ key: task.id }} out:send={{ key: task.id }}>
      <TaskRow
        node={{ task, subtasks: [] }}
        place={place(task)}
        tags={byId.get(task.listId)?.list.tags}
        members={members.current.get(task.listId)}
        {starred}
        shopping={false}
        canIndent={false}
        hasTaskAbove={false}
        readOnly={!canEdit(byId.get(task.listId)?.member)}
        expanded={false}
        ontoggle={() => {}}
        onindented={() => {}}
      />
    </li>
  {/each}
</ul>

<style>
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
  }
</style>
