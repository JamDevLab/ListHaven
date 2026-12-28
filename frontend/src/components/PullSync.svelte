<script lang="ts">
  // Pulling the page down syncs at once. Sits inside the element that is pulled; only with an account.
  import { IconRefresh } from '../icons/ui'
  import { sync, syncStatus } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { buzz } from './haptic'
  import { pullDown } from './pullDown'

  const TRIGGER = 56 // px the mark travels until letting go syncs
  const LONGEST_MS = 10_000 // an unreachable server can take minutes to fail

  let offset = $state(0)
  let phase = $state<'idle' | 'pull' | 'sync' | 'failed'>('idle')
  const wait = (ms: number) => new Promise((done) => setTimeout(done, ms))

  async function run() {
    phase = 'sync'
    offset = TRIGGER
    buzz()
    // At least a moment, so a quick round is seen at all.
    await Promise.all([Promise.race([sync.syncNow(), wait(LONGEST_MS)]), wait(500)])
    if (syncStatus() !== 'synced') {
      phase = 'failed'
      await wait(2500)
    }
    phase = 'idle'
    offset = 0
  }

  const pull = pullDown({
    enabled: () => syncStatus() !== null && phase === 'idle',
    move: (dy) => {
      phase = 'pull'
      offset = Math.min(TRIGGER + 12, dy / 2) // half speed: it feels like pulling against something
    },
    end: () => {
      if (offset >= TRIGGER) return void run()
      phase = 'idle'
      offset = 0
    },
  })
</script>

<div
  class="mark {phase}"
  role={phase === 'idle' ? undefined : 'status'}
  style:transform="translate(-50%, {offset - 48}px)"
  style:opacity={offset / TRIGGER}
  {@attach (el) => pull(el.parentElement!)}
>
  {#if phase === 'failed' && syncStatus()}
    {t(`sync.${syncStatus()!}`)}
  {:else}
    <span class="turn" style:rotate="{offset * 4}deg" aria-label={phase === 'sync' ? t('sync.pending') : undefined}><IconRefresh size={18} /></span>
  {/if}
</div>

<style>
  .mark {
    position: absolute;
    top: 0;
    left: 50%;
    z-index: 6;
    display: grid;
    place-items: center;
    min-width: 36px;
    height: 36px;
    border-radius: 18px;
    background: var(--surface);
    box-shadow: var(--shadow);
    color: var(--accent);
    pointer-events: none;
    white-space: nowrap;
  }
  .mark:not(.pull) {
    transition:
      transform 0.2s,
      opacity 0.2s;
  }
  .failed {
    padding: 0 14px;
    color: var(--ink);
  }
  .turn {
    display: grid;
  }
  .sync .turn {
    animation: turn 0.8s linear infinite;
  }
  @keyframes turn {
    to {
      transform: rotate(360deg);
    }
  }
</style>
