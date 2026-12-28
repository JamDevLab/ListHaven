<script lang="ts">
  // A line instead of the filled icon of the set, so that ticking can draw it.
  let { size = 24 }: { size?: number | string } = $props()
</script>

<svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4.500 12.500l5 5l10-10.500" /></svg>
