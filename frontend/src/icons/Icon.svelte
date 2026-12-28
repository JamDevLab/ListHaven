<script lang="ts">
  let { d, size = 24, class: cls }: { d: string; size?: number | string; class?: string } = $props()
</script>

<svg class={cls} width={size} height={size} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path {d} /></svg>
