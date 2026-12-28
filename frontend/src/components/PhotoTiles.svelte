<script lang="ts">
  // The entries of a collection as a grid of photos. A tap looks at the photo; everything else is in the details.
  import type { Member } from '../account/api'
  import { route, ui } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { itemIcon } from '../icons/icons'
  import IconCheck from '../icons/IconCheck.svelte'
  import { IconDots, IconStarFilled } from '../icons/ui'
  import type { TaskNode } from '../listtypes/arrange'
  import { memberIn, nameIn } from '../lists/memberNames.svelte'
  import { photoOf } from '../photos/photo'
  import { assigneeOf } from '../tasks/reminders'
  import Avatar from './Avatar.svelte'
  import { dragSort, type AwayTarget, type DropTarget } from './dragSort'
  import { hold } from './hold'
  import { rowFlip, tilePop } from './motion'
  import SharpPhoto from './SharpPhoto.svelte'

  interface Props {
    nodes: TaskNode[]
    starred: Set<string>
    readOnly?: boolean
    members?: Member[]
    /** Sorts within the list; left out when it is not in its own order. */
    ondrop?: (id: string, target: DropTarget) => void
    /** A tile was dragged to another list. */
    onaway: (id: string, target: AwayTarget) => void
  }
  let { nodes, starred, readOnly = false, members = [], ondrop, onaway }: Props = $props()
</script>

<ul class="photos">
  {#each nodes as { task } (task.id)}
    {@const Icon = itemIcon(task)}
    {@const photo = photoOf(task)}
    {@const who = members.length > 1 ? assigneeOf(task) : undefined}
    <li
      class="tile"
      class:done={task.done}
      data-drop-id={ondrop && !task.done ? task.id : undefined}
      data-drop-across
      animate:rowFlip
      in:tilePop
      out:tilePop
      {@attach !readOnly && !task.done && dragSort(task.id, ondrop ?? (() => {}), '.photos', onaway)}
      {@attach !readOnly && hold(() => (ui.move = { id: task.id, listId: task.listId }))}
    >
      <button class="main" aria-label={photo ? t('photo.openOf', { title: task.title }) : task.title} onclick={() => (photo ? (ui.photo = { ...photo, listId: task.listId, title: task.title }) : route.openTask(task.id))}>
        <span class="pic">{#if photo}<SharpPhoto {photo} listId={task.listId} />{:else}<Icon size={40} />{/if}</span>
        <span class="nm">{task.title}</span>
      </button>
      <span class="marks">
        {#if task.done}<span class="tick"><IconCheck size={13} /></span>{/if}
        {#if starred.has(task.id)}<span class="star"><IconStarFilled size={13} /></span>{/if}
        {#if who}<span role="img" aria-label={t('assign.to', { name: nameIn(members, who) ?? t('assign.unknown') })}><Avatar person={memberIn(members, who)} size={20} /></span>{/if}
      </span>
      <button class="info" aria-label={t('task.details')} onclick={() => route.openTask(task.id)}><IconDots size={16} /></button>
    </li>
  {/each}
</ul>

<style>
  .photos {
    list-style: none;
    margin: 0;
    padding: 4px 0 10px;
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(144px, 1fr));
    gap: 8px;
  }
  .tile {
    position: relative;
    min-width: 0;
  }
  button {
    border: 0;
    padding: 0;
    background: none;
    cursor: pointer;
  }
  .main {
    display: block;
    width: 100%;
    border-radius: 14px;
    color: var(--ink);
  }
  .pic {
    display: grid;
    place-items: center;
    aspect-ratio: 1;
    overflow: hidden;
    border-radius: 14px;
    background: var(--tile);
    color: var(--muted);
  }
  .nm {
    display: block;
    padding: 6px 4px 4px;
    overflow: hidden;
    font-size: 13px;
    font-weight: 600;
    line-height: 1.25;
    text-align: left;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .marks {
    position: absolute;
    top: 8px;
    left: 8px;
    display: flex;
    align-items: center;
    gap: 5px;
    pointer-events: none;
  }
  .tick,
  .star {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 50%;
    background: var(--surface);
    color: var(--accent);
  }
  .tick {
    background: var(--accent);
    color: var(--on-accent);
  }
  .done .pic {
    opacity: 0.55;
  }
  .done .nm {
    color: var(--muted);
    text-decoration: line-through;
  }
  /* On a photo of any brightness: its own background. */
  .info {
    position: absolute;
    top: 6px;
    right: 6px;
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border-radius: 50%;
    background: color-mix(in srgb, var(--surface) 82%, transparent);
    color: var(--ink);
  }
  @media (hover: hover) {
    .main:hover .pic {
      filter: brightness(0.94);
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
