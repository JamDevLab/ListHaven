<script lang="ts">
  // The photo of a task: add, look at, replace, remove. The picture is made smaller here, before anything is stored.
  import { photos, ui } from '../app/app.svelte'
  import { IconCamera } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { shrink, type Photo } from '../photos/photo'
  import { isTouch } from './haptic'
  import SharpPhoto from './SharpPhoto.svelte'

  interface Props {
    photo?: Photo
    listId: string
    title: string
    readOnly?: boolean
    /** The list wants photos; without it one that is there can only be removed. */
    canAdd?: boolean
    /** In a collection the photo is what matters: over the full width. */
    large?: boolean
    onchange: (photo: Photo | undefined) => void
  }
  let { photo, listId, title, readOnly = false, canAdd = true, large = false, onchange }: Props = $props()

  let picker = $state<HTMLInputElement>()
  let camera = $state<HTMLInputElement>()
  let busy = $state(false)
  let failed = $state(false)

  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = '' // the same file can be picked again
    if (!file) return
    busy = true
    failed = false
    try {
      onchange(await photos.add(await shrink(file)))
    } catch (e) {
      console.warn('photo:', e)
      failed = true
    } finally {
      busy = false
    }
  }
</script>

<div class={["photo", { large }]} role="group" aria-label={t('photo.title')}>
  {#if photo}
    <button type="button" class="thumb" aria-label={t('photo.open')} onclick={() => (ui.photo = { ...photo, listId, title })}>{#if large}<SharpPhoto {photo} {listId} />{:else}<img src={photo.thumb} alt="" />{/if}</button>
  {/if}
  {#if !readOnly && canAdd}
    <!-- `accept` and `capture` tell the browser what to offer: pictures, or the camera at once. -->
    <input bind:this={picker} type="file" accept="image/*" hidden onchange={(e) => pick(e.currentTarget)} />
    <button type="button" class="btn" disabled={busy} onclick={() => picker?.click()}>{#if !photo}<IconCamera size={18} />{/if}{t(photo ? 'photo.replace' : 'photo.add')}</button>
    {#if isTouch()}
      <!-- `capture` opens the phone's own camera app; the first button often offers only stored pictures. -->
      <input bind:this={camera} type="file" accept="image/*" capture="environment" hidden onchange={(e) => pick(e.currentTarget)} />
      <button type="button" class="btn" disabled={busy} onclick={() => camera?.click()}>{t('photo.take')}</button>
    {/if}
  {/if}
  {#if photo && !readOnly}<button type="button" class="btn" disabled={busy} onclick={() => onchange(undefined)}>{t('photo.remove')}</button>{/if}
  {#if busy}<span role="status">{t('photo.busy')}</span>{:else if failed}<span class="failed" role="alert">{t('photo.failed')}</span>{/if}
</div>

<style>
  .photo {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
  }
  .thumb {
    padding: 0;
    border: 0;
    border-radius: 12px;
    background: none;
    cursor: zoom-in;
  }
  .thumb img {
    display: block;
    width: 88px;
    height: 88px;
    border-radius: 12px;
    object-fit: cover;
  }
  .large .thumb {
    width: 100%;
    height: 220px;
    overflow: hidden;
  }
  .large .btn {
    flex: 1;
  }
  .btn {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
    height: 40px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 20px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    line-height: 1;
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover {
      background: var(--hover);
    }
  }
  span {
    font-size: 13px;
    color: var(--muted);
  }
  .failed {
    color: var(--danger);
  }
</style>
