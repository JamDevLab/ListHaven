<script lang="ts">
  // A person as a circle: their picture, or a colour with letters. "?" for somebody who is no longer in the list.
  import type { Avatar as Picture, Person } from '../account/api'
  import { firstCharacters, initials } from '../lists/initials'

  let { person, size = 22 }: { person?: Person; size?: number } = $props()
  const { color, letters, image } = $derived<Partial<Picture>>(person?.avatar ?? {})
</script>

<span aria-hidden="true" data-color={color} style:width="{size}px" style:height="{size}px" style:font-size="{size * 0.45}px"
  >{#if image}<img src={image} alt="" draggable="false" />{:else if person}{(letters && firstCharacters(letters, 2)) || initials(person.displayName)}{:else}?{/if}</span
>

<style>
  span {
    flex: none;
    display: grid;
    place-items: center;
    overflow: hidden;
    border-radius: 50%;
    background: color-mix(in srgb, var(--tag, var(--muted)) 24%, var(--surface));
    color: color-mix(in srgb, var(--tag, var(--muted)) 60%, var(--ink));
    font-weight: 700;
    line-height: 1;
  }
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
