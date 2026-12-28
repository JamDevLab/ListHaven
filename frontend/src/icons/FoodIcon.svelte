<script lang="ts">
  // A coloured icon; takes the props of the other icons.
  let { body, grid, size = 24, class: cls }: { body: string; grid: number; size?: number | string; class?: string } = $props()
</script>

<!-- `body` comes from the bundled icon data, never from a user. -->
<svg class={['food', cls]} width={size} height={size} viewBox="0 0 {grid} {grid}" aria-hidden="true">{@html body}</svg>
