<script lang="ts">
  // The large photo of a task. Until it is there, and when it cannot be had, the preview stands in for it.
  import { photos } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import type { Photo } from '../photos/photo'
  import Dialog from './Dialog.svelte'

  let { photo, onclose }: { photo: Photo & { listId: string; title: string }; onclose: () => void } = $props()

  let url = $state('')
  let missing = $state(false)
  $effect(() => {
    let made = ''
    let left = false
    photos.load(photo.listId, photo.id).then(
      (blob) => {
        if (left) return
        // An object URL is an address for data in memory; it has to be given back.
        if (blob) url = made = URL.createObjectURL(blob)
        else missing = true
      },
      () => (missing = true),
    )
    return () => {
      left = true
      if (made) URL.revokeObjectURL(made)
    }
  })
</script>

<Dialog page center width={960} title={photo.title || t('photo.title')} {onclose}>
  <div class="view">
    <img src={url || photo.thumb} alt={t('photo.title')} class:small={!url} />
    {#if missing}<p role="status">{t('photo.missing')}</p>{:else if !url}<p role="status">{t('photo.loading')}</p>{/if}
  </div>
</Dialog>

<style>
  .view {
    display: grid;
    place-content: center;
    justify-items: center;
    gap: 12px;
    min-height: 240px;
  }
  img {
    max-width: 100%;
    max-height: calc(100dvh - 160px);
    border-radius: 12px;
  }
  .small {
    width: 240px;
  }
  p {
    margin: 0;
    max-width: 40ch;
    font-size: 14px;
    text-align: center;
    color: var(--muted);
  }
</style>
