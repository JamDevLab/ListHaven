<script lang="ts">
  // Picks several photos at once; each becomes an entry of the list.
  import { photos, tasks } from '../app/app.svelte'
  import { offerUndo } from '../app/undo.svelte'
  import { IconCamera } from '../icons/ui'
  import { t } from '../i18n/i18n'
  import { shrink, titleOfFile } from '../photos/photo'
  import { markUserChange } from './motion'

  let { listId, atTop, own }: { listId: string; atTop: boolean; /** Values every new entry gets. */ own: Record<string, unknown> } = $props()

  let picker = $state<HTMLInputElement>()
  let busy = $state(false)
  let skipped = $state(0)

  async function add(input: HTMLInputElement) {
    const files = [...(input.files ?? [])]
    input.value = '' // the same files can be picked again
    if (!files.length) return
    busy = true
    skipped = 0
    const ids: string[] = []
    // One after the other: a large picture takes a lot of memory while it is open.
    for (const file of atTop ? files.reverse() : files) {
      try {
        const photo = await photos.add(await shrink(file))
        markUserChange()
        ids.push((await tasks.add(listId, { title: titleOfFile(file.name) || t('photo.title'), attrs: { ...own, photo } }, { at: atTop ? 'top' : 'bottom' })).id)
      } catch (e) {
        console.warn('photo:', e)
        skipped++
      }
    }
    busy = false
    if (ids.length) {
      offerUndo(t('undo.pasted', { n: ids.length }), async () => {
        for (const id of ids) await tasks.remove(id)
      })
    }
  }
</script>

<input bind:this={picker} type="file" accept="image/*" multiple hidden onchange={(e) => add(e.currentTarget)} />
<button type="button" class="wide" class:busy disabled={busy} aria-label={t('photos.add')} title={t('photos.add')} onclick={() => picker?.click()}><IconCamera size={20} /></button>
{#if busy}<p role="status">{t('photo.busy')}</p>{:else if skipped}<p role="alert">{t('photos.skipped', { n: skipped })}</p>{/if}

<style>
  button {
    display: grid;
    place-items: center;
    width: 44px;
    height: 36px;
    padding: 0;
    border: 0;
    border-radius: 9px;
    background: var(--bg);
    color: var(--muted);
    cursor: pointer;
  }
  @media (hover: hover) {
    button:hover {
      background: var(--tile);
    }
  }
  .busy {
    opacity: 0.5;
  }
  p {
    flex-basis: 100%;
    margin: 0;
    font-size: 13px;
    color: var(--muted);
  }
  p[role='alert'] {
    color: var(--danger);
  }
  @media (max-width: 899px) {
    button {
      width: 52px;
      height: 44px;
    }
  }
</style>
