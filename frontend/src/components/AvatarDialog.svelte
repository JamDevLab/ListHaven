<script lang="ts">
  // Changes the circle of a person: one's own (Options → Account), or another account's (Options → Server).
  import { untrack } from 'svelte'
  import type { Avatar as Picture, Person } from '../account/api'
  import { t } from '../i18n/i18n'
  import { firstCharacters, initials } from '../lists/initials'
  import { TAG_COLORS } from '../lists/tags'
  import { avatarImage } from '../photos/photo'
  import Avatar from './Avatar.svelte'
  import Dialog from './Dialog.svelte'
  import { popIn, unfold } from './motion'

  let { person, own = false, save, onclose }: { person: Person; own?: boolean; save: (avatar: Picture) => Promise<unknown>; onclose: () => void } = $props()

  const start = untrack(() => person.avatar)
  let color = $state(start?.color ?? TAG_COLORS[0])
  let letters = $state(start?.letters ?? '')
  let image = $state(start?.image ?? undefined)
  let error = $state('')
  let busy = $state(false)
  let picker = $state<HTMLInputElement>()

  const chosen = $derived<Picture>({ color, ...(letters.trim() && { letters: firstCharacters(letters, 2) }), ...(image && { image }) })
  const before = untrack(() => JSON.stringify(chosen))

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = '' // the same file can be picked again
    if (!file) return
    error = ''
    await avatarImage(file).then((url) => (image = url), () => (error = t('photo.failed')))
  }

  async function submit(e: SubmitEvent) {
    e.preventDefault()
    busy = true
    error = ''
    try {
      await save($state.snapshot(chosen))
      onclose()
    } catch {
      error = t('avatar.error')
      busy = false
    }
  }
</script>

<Dialog title={own ? t('avatar.title') : t('avatar.of', { name: person.displayName })} {onclose} width={400} float unsaved={() => !busy && JSON.stringify(chosen) !== before}>
  <form onsubmit={submit}>
    <div class="top">
      <Avatar person={{ displayName: person.displayName, avatar: chosen }} size={84} />
      <div class="buttons">
        <!-- `accept` tells the browser to offer pictures only. -->
        <input bind:this={picker} type="file" accept="image/*" hidden onchange={(e) => pick(e.currentTarget)} />
        <button type="button" class="btn" onclick={() => picker?.click()}>{t(image ? 'photo.replace' : 'avatar.choose')}</button>
        {#if image}<button type="button" class="btn" in:popIn onclick={() => (image = undefined)}>{t('photo.remove')}</button>{/if}
      </div>
    </div>
    {#if !image}
      <div class="colors" transition:unfold role="group" aria-label={t('avatar.color')}>
        {#each TAG_COLORS as c (c)}
          <button type="button" class="swatch" data-color={c} aria-label={t(`tags.${c}`)} title={t(`tags.${c}`)} aria-pressed={color === c} onclick={() => (color = c)}></button>
        {/each}
      </div>
      <label transition:unfold>
        {t('avatar.letters')}
        <input bind:value={letters} placeholder={initials(person.displayName)} maxlength="16" autocomplete="off" />
        <small>{t('avatar.lettersHint')}</small>
      </label>
    {/if}
    <small>{t(own ? 'avatar.hint' : 'avatar.hintOf')}</small>
    {#if error}<p role="alert" transition:unfold>{error}</p>{/if}
    <button class="btn save" disabled={busy}>{t('dialog.save')}</button>
  </form>
</Dialog>

<style>
  form {
    display: grid;
    gap: 16px;
    padding-bottom: 8px;
  }
  .top {
    display: flex;
    align-items: center;
    gap: 18px;
  }
  .buttons,
  .colors {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .swatch {
    width: 36px;
    height: 36px;
    padding: 0;
    border: 5px solid var(--surface);
    border-radius: 50%;
    background: var(--tag);
    cursor: pointer;
  }
  .swatch[aria-pressed='true'] {
    outline: 2px solid var(--tag);
    outline-offset: -2px;
  }
  label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: var(--muted);
  }
  label input {
    height: 44px;
    min-width: 0;
    padding: 0 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    font-size: 16px;
  }
  small {
    font-size: 13px;
    color: var(--muted);
  }
  p {
    margin: 0;
    font-size: 13px;
    color: var(--danger);
  }
  .btn {
    height: 40px;
    padding: 0 16px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
  }
  .save {
    justify-self: end;
    border-color: transparent;
    background: var(--accent);
    color: var(--on-accent);
    font-weight: 600;
  }
  .btn:disabled {
    opacity: 0.5;
    cursor: default;
  }
  @media (hover: hover) {
    .btn:not(.save):hover {
      background: var(--hover);
    }
  }
</style>
