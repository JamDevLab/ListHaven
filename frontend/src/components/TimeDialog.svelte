<script lang="ts">
  // The time as a clock face, like Android's: first the hour, then the minute. The two numbers can be typed too.
  import type { Attachment } from 'svelte/attachments'
  import { IconKeyboard } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { untrack } from 'svelte'
  import { cubicOut } from 'svelte/easing'
  import { Tween } from 'svelte/motion'
  import { scale } from 'svelte/transition'
  import { DIAL_HOURS, DIAL_MINUTES, dialPosition, dialValue, type DialPart } from './dial'
  import Dialog from './Dialog.svelte'
  import { buzz, isTouch } from './haptic'
  import { ms, unfold } from './motion'

  let { value, after, onpick, onclose }: { value: string; /** Only later times can be chosen. */ after?: string; onpick: (time: string) => void; onclose: () => void } = $props()

  const two = (n: number) => String(n).padStart(2, '0')
  const soon = `${two((new Date().getHours() + 1) % 24)}:00`
  const start = untrack(() => value || (after && soon <= after ? '23:59' : soon))
  const time = $state({ hour: +start.slice(0, 2), minute: +start.slice(3, 5) })
  let part = $state<DialPart>('hour')
  /** On phones the on-screen keyboard only comes when asked for. */
  let typing = $state(!isTouch())
  /** What is in the field while typing: "0" must not turn into "00" before the second digit. */
  let draft = $state<string | null>(null)
  const inputs: Partial<Record<DialPart, HTMLInputElement>> = {}

  /** The hand as an angle and a length, so it sweeps around the face instead of across it. */
  const polar = () => {
    const { x, y } = dialPosition(part, time[part])
    return { angle: Math.atan2(y, x), length: Math.hypot(x, y) }
  }
  const sweep = new Tween(untrack(polar), { easing: cubicOut })
  let dragged = false
  $effect(() => {
    const to = polar()
    const from = untrack(() => sweep.target.angle)
    const turn = to.angle - from
    to.angle = from + Math.atan2(Math.sin(turn), Math.cos(turn)) // the short way round
    void sweep.set(to, { duration: dragged ? 0 : ms(220) })
  })
  const hand = $derived({ x: Math.cos(sweep.current.angle) * sweep.current.length, y: Math.sin(sweep.current.angle) * sweep.current.length })
  const numbers = $derived(part === 'hour' ? DIAL_HOURS : DIAL_MINUTES)

  const text = $derived(`${two(time.hour)}:${two(time.minute)}`)
  const late = $derived(!!after && text <= after)
  /** A number on the face that is over: an hour with no minute left, or a minute of this hour. */
  const over = (n: number) => !!after && (part === 'hour' ? `${two(n)}:59` : `${two(time.hour)}:${two(n)}`) <= after

  function set(which: DialPart, n: number) {
    const max = which === 'hour' ? 24 : 60
    draft = null
    time[which] = (n + max) % max
  }
  /** Read from the field: two digits complete it, and the hour then hands over to the minute. */
  function typed(which: DialPart, input: HTMLInputElement) {
    const digits = input.value.replace(/\D/g, '').slice(-2)
    draft = digits
    if (digits && +digits < (which === 'hour' ? 24 : 60)) time[which] = +digits
    if (digits.length === 2 && which === 'hour') inputs.minute?.select()
  }
  function key(e: KeyboardEvent, which: DialPart) {
    if (e.key === 'Enter') {
      e.preventDefault() // it would send the form this dialog was opened from
      return done()
    }
    const step = { ArrowUp: 1, ArrowDown: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    set(which, time[which] + step)
  }

  /** Dragging moves the hand by single minutes; a tap goes to the nearest five. */
  const dial: Attachment<HTMLElement> = (el) => {
    let from: { x: number; y: number } | null = null
    const point = (e: PointerEvent, step: number) => {
      const box = el.getBoundingClientRect()
      const radius = box.width / 2
      const next = dialValue(part, (e.clientX - box.left - radius) / radius, (e.clientY - box.top - radius) / radius, step)
      if (over(next)) return
      if (next !== time[part]) buzz()
      time[part] = next
      // This hour, but its chosen minute is over: the next five minutes.
      if (part === 'hour' && late) time.minute = Math.min(59, 5 * Math.floor(+after!.slice(3) / 5 + 1))
    }
    const down = (e: PointerEvent) => {
      from = { x: e.clientX, y: e.clientY }
      dragged = false
      el.setPointerCapture(e.pointerId)
      point(e, 5)
    }
    const move = (e: PointerEvent) => {
      if (!from || Math.hypot(e.clientX - from.x, e.clientY - from.y) <= 6) return
      dragged = true
      point(e, 1)
    }
    const up = () => {
      dragged = false
      if (from && part === 'hour') part = 'minute'
      from = null
    }
    const cancel = () => ((from = null), (dragged = false))
    el.addEventListener('pointerdown', down)
    el.addEventListener('pointermove', move)
    el.addEventListener('pointerup', up)
    el.addEventListener('pointercancel', cancel)
  }

  const done = () => late || onpick(text)
</script>

{#snippet number(which: DialPart, label: string)}
  <input
    {@attach (el) => void (inputs[which] = el)}
    class={{ active: part === which }}
    aria-label={label}
    inputmode={typing ? 'numeric' : 'none'}
    autocomplete="off"
    maxlength="2"
    value={part === which && draft !== null ? draft : two(time[which])}
    onfocus={(e) => ((part = which), (draft = null), typing && e.currentTarget.select())}
    oninput={(e) => typed(which, e.currentTarget)}
    onblur={() => (draft = null)}
    onkeydown={(e) => key(e, which)}
  />
{/snippet}

<Dialog title={t('time.title')} {onclose} width={360} float>
    <div class="numbers">
      {@render number('hour', t('time.hour'))}
      <span>:</span>
      {@render number('minute', t('time.minute'))}
    </div>
    {#if late}<p role="status" transition:unfold>{t('time.past')}</p>{/if}
    <div class="dial" aria-hidden="true" {@attach dial}>
      <svg viewBox="-1 -1 2 2">
        <line x2={hand.x} y2={hand.y} />
        <circle r="0.025" />
        <circle cx={hand.x} cy={hand.y} r="0.15" />
      </svg>
      {#key part}
        <div class="face" in:scale={{ start: 0.85, duration: ms(200) }}>
          {#each numbers as n (n)}
            {@const at = dialPosition(part, n)}
            <span class={{ on: n === time[part], inner: part === 'hour' && n >= 12, over: over(n) }} style:left="{50 + at.x * 50}%" style:top="{50 + at.y * 50}%">{part === 'hour' ? n : two(n)}</span>
          {/each}
        </div>
      {/key}
    </div>
  {#snippet footer()}
    <div class="buttons">
      {#if isTouch()}
        <button type="button" class="keys" aria-label={t('time.type')} title={t('time.type')} aria-pressed={typing} onclick={() => ((typing = !typing), inputs[part]?.blur(), setTimeout(() => inputs[part]?.focus()))}><IconKeyboard size={20} /></button>
      {/if}
      <button type="button" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="button" data-autofocus disabled={late} onclick={done}>{t('time.ok')}</button>
    </div>
  {/snippet}
</Dialog>

<style>
  .numbers {
    display: flex;
    justify-content: center;
    align-items: center;
    gap: 10px;
    font: 500 48px var(--font-display);
  }
  input {
    width: 110px;
    height: 84px;
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: var(--tile);
    color: var(--ink);
    font: inherit;
    text-align: center;
    transition: background-color 0.2s;
  }
  input.active {
    background: color-mix(in srgb, var(--accent) 35%, var(--surface));
  }
  input:focus-visible {
    outline: 2px solid var(--accent);
  }
  .dial {
    position: relative;
    width: min(280px, 42dvh);
    aspect-ratio: 1;
    margin: 22px auto 6px;
    border-radius: 50%;
    background: var(--tile);
    touch-action: none;
    user-select: none;
    cursor: pointer;
  }
  .face,
  svg {
    position: absolute;
    inset: 0;
    fill: var(--accent);
    stroke: var(--accent);
    stroke-width: 0;
  }
  line {
    stroke-width: 0.015;
  }
  .dial span {
    position: absolute;
    translate: -50% -50%;
    pointer-events: none;
    font-size: 16px;
    transition: color 0.15s;
  }
  .dial .inner {
    font-size: 14px;
  }
  .dial .over {
    opacity: 0.3;
  }
  p {
    margin: 10px 0 -10px;
    color: var(--danger);
    font-size: 13px;
    text-align: center;
  }
  button:disabled {
    opacity: 0.35;
    cursor: default;
  }
  .dial .on {
    color: var(--on-accent);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  button {
    height: 40px;
    padding: 0 16px;
    border: 0;
    border-radius: 10px;
    background: none;
    color: var(--accent);
    font-weight: 600;
    cursor: pointer;
  }
  .keys {
    display: grid;
    place-items: center;
    width: 40px;
    padding: 0;
    margin-right: auto;
    color: var(--muted);
  }
  .keys[aria-pressed='true'] {
    color: var(--accent);
  }
</style>
