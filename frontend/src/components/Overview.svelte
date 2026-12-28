<script lang="ts">
  // Frame of a page that shows tasks from all lists (Today, Calendar, Search).
  import type { Snippet } from 'svelte'
  import { pageIn } from './motion'

  let { title, wide = false, children }: { title: string; wide?: boolean; children: Snippet } = $props()
</script>

<section class:wide in:pageIn|global aria-label={title}>
  <h2>{title}</h2>
  <div class="scroll">{@render children()}</div>
</section>

<style>
  section {
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    width: 100%;
    max-width: 720px;
    padding: 0 18px;
  }
  section.wide {
    max-width: 1200px;
  }
  h2 {
    padding: 20px 0 8px;
    font-size: 24px;
    line-height: 1.15;
  }
  .scroll {
    flex: 1;
    min-height: 0;
    overflow-y: auto;
    margin: 0 -18px;
    padding: 0 18px 40px;
  }
  @media (max-width: 899px) {
    section {
      padding: 0 14px;
    }
    /* The top bar shows the title. */
    h2 {
      display: none;
    }
    .scroll {
      margin: 0 -14px;
      padding: 4px 14px 24px;
    }
  }
</style>
