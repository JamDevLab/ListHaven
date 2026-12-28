<script lang="ts">
  // A number that rolls when it changes: up when it grows, down when it shrinks.
  import { untrack } from 'svelte'
  import { fly } from 'svelte/transition'
  import { ms } from './motion'

  let { n }: { n: number } = $props()
  let before = untrack(() => n)
  const roll = (node: Element) => {
    const y = n > before ? 9 : -9
    before = n
    return fly(node, { y, duration: ms(200) })
  }
</script>

<span class="cnt">{#key n}<span in:roll>{n}</span>{/key}</span>

<style>
  .cnt {
    overflow: hidden;
    font-size: 12px;
    color: var(--muted);
    font-variant-numeric: tabular-nums;
  }
  .cnt span {
    display: block;
  }
</style>
