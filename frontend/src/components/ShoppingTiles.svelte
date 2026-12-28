<script lang="ts">
  import type { Member } from '../account/api'
  import { memberIn, nameIn } from '../lists/memberNames.svelte'
  import { assigneeOf } from '../tasks/reminders'
  import Avatar from './Avatar.svelte'
  import { IconDots, IconStarFilled } from '../icons/ui'
  import IconCheck from '../icons/IconCheck.svelte'
  import { quantityText, route, ui } from '../app/app.svelte'
  import { setDone } from '../app/undo.svelte'
  import { t } from '../i18n/i18n'
  import { photoOf } from '../photos/photo'
  import { itemIcon } from '../icons/icons'
  import { groupOf, type TaskNode } from '../listtypes/arrange'
  import type { ListType } from '../listtypes/listTypes'
  import { categoryColor } from '../listtypes/categoryColor'
  import { dragSort, type AwayTarget } from './dragSort'
  import { buzz } from './haptic'
  import { hold } from './hold'
  import { rowFlip, tilePop } from './motion'

  let { nodes, type, starred, readOnly = false, members = [], onaway }: { members?: Member[]; nodes: TaskNode[]; type: ListType; starred: Set<string>; readOnly?: boolean; /** A tile was dragged to another list. */ onaway: (id: string, target: AwayTarget) => void } = $props()
</script>

<ul class="tiles">
  {#each nodes as { task } (task.id)}
    {@const Icon = itemIcon(task)}
    {@const photo = photoOf(task)}
    {@const q = quantityText(task.attrs)}
    {@const who = members.length > 1 ? assigneeOf(task) : undefined}
    <li class="tile" class:done={task.done} data-color={categoryColor(groupOf(task, type))} animate:rowFlip in:tilePop out:tilePop {@attach !readOnly && !task.done && dragSort(task.id, () => {}, '.tiles', onaway)} {@attach !readOnly && hold(() => (ui.move = { id: task.id, listId: task.listId }))}>
      <button
        class="main"
        role="checkbox"
        aria-checked={task.done}
        aria-label={t(task.done ? 'task.markOpen' : 'task.markDone', { title: task.title })}
        disabled={readOnly}
        onclick={() => {
          if (!task.done) buzz()
          setDone(task.id, task.title, !task.done)
        }}
      >
        <span class="pic">{#if photo}<img src={photo.thumb} alt="" draggable="false" />{:else}<Icon size={34} />{/if}</span>
        <span class="nm">{task.title}</span>
      </button>
      <span class="marks">
        {#if task.done}<span class="tick"><IconCheck size={13} /></span>{/if}
        {#if q}<span class="q">{q}</span>{/if}
        {#if starred.has(task.id)}<span class="star"><IconStarFilled size={13} /></span>{/if}
        {#if who}<span role="img" aria-label={t('assign.to', { name: nameIn(members, who) ?? t('assign.unknown') })}><Avatar person={memberIn(members, who)} size={20} /></span>{/if}
      </span>
      <button class="info" aria-label={t('task.details')} onclick={() => route.openTask(task.id)}><IconDots size={16} /></button>
    </li>
  {/each}
</ul>

<style>
  .tiles {
    list-style: none;
    margin: 0;
    padding: 4px 0 10px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(104px, 1fr));
    gap: 8px;
  }
  .tile {
    position: relative;
    min-width: 0;
    border-radius: 16px;
    background: color-mix(in srgb, var(--tag) 13%, var(--surface));
  }
  button {
    background: none;
    border: 0;
    padding: 0;
    cursor: pointer;
  }
  .main {
    width: 100%;
    height: 100%;
    min-height: 112px;
    display: flex;
    flex-direction: column;
    align-items: center;
    padding: 32px 8px 10px;
    border-radius: 16px;
    color: var(--ink);
  }
  .pic {
    display: grid;
    color: color-mix(in srgb, var(--tag) 72%, var(--ink));
  }
  .pic img {
    width: 52px;
    height: 52px;
    border-radius: 10px;
    object-fit: cover;
  }
  .nm {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    margin: auto 0;
    padding-top: 6px;
    max-width: 100%;
    overflow: hidden;
    overflow-wrap: anywhere;
    hyphens: auto;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
    text-align: center;
  }
  .marks {
    position: absolute;
    top: 8px;
    left: 8px;
    right: 36px;
    display: flex;
    align-items: center;
    gap: 5px;
    pointer-events: none; /* a tap here ticks the item too */
  }
  .q {
    min-width: 0;
    padding: 1px 7px;
    overflow: hidden;
    border-radius: 8px;
    background: var(--surface);
    font-size: 12px;
    font-weight: 600;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .star {
    display: grid;
    color: var(--accent);
  }
  .done {
    background: var(--tile);
  }
  .done .pic,
  .done .nm {
    color: var(--muted);
  }
  .done .pic {
    opacity: 0.5;
    filter: grayscale(1);
  }
  .done .nm {
    text-decoration: line-through;
  }
  .tick {
    display: grid;
    place-items: center;
    flex: none;
    width: 20px;
    height: 20px;
    border-radius: 50%;
    background: var(--accent);
    color: var(--on-accent);
  }
  .info {
    position: absolute;
    top: 0;
    right: 0;
    width: 36px;
    height: 36px;
    display: grid;
    place-items: center;
    border-radius: 12px;
    color: var(--muted);
  }
  @media (hover: hover) {
    .main:hover {
      background: color-mix(in srgb, var(--tag) 9%, transparent);
    }
    .info {
      opacity: 0;
    }
    .tile:hover .info,
    .info:focus-visible {
      opacity: 1;
    }
  }
</style>
