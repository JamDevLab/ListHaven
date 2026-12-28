<script lang="ts">
  // The tags of a list as buttons: which ones a task has, or which ones the search asks for.
  import type { Tag } from '../lists/tags'

  let { tags, chosen, label, ontoggle }: { tags: Tag[]; chosen: string[]; label: string; ontoggle: (id: string) => void } = $props()
</script>

<div role="group" aria-label={label}>
  {#each tags as tag (tag.id)}
    <button type="button" class="tag" data-color={tag.color} aria-pressed={chosen.includes(tag.id)} onclick={() => ontoggle(tag.id)}>{tag.name}</button>
  {/each}
</div>

<style>
  div {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }
  button {
    min-height: 30px;
    max-width: 100%;
    padding: 4px 12px;
    border: 1px solid var(--line);
    border-radius: 15px;
    background: var(--bg);
    overflow-wrap: anywhere;
    font: inherit;
    text-align: left;
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover:enabled {
      border-color: var(--tag);
    }
  }
  button[aria-pressed='true'] {
    border-color: var(--tag);
    background: color-mix(in srgb, var(--tag) 18%, var(--surface));
  }
  /* The tick takes the place of the dot, so the button keeps its width. */
  button[aria-pressed='true']::before {
    content: '✓' / '';
    background: none;
    font-weight: 700;
    line-height: 8px;
  }
  button:disabled {
    cursor: default;
  }
</style>
