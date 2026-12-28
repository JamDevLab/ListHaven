<script lang="ts">
  // A photo in a tile: the preview at once, and the large photo instead while the tile is on the screen.
  import { photos } from '../app/app.svelte'
  import type { Photo } from '../photos/photo'

  let { photo, listId }: { photo: Photo; listId: string } = $props()

  let url = $state('')
  /** Off the screen its memory is given back: a large photo takes several MB there. */
  function sharpen(id: string, list: string) {
    return (el: HTMLElement) => {
      let shown = false
      let timer: ReturnType<typeof setTimeout> | undefined
      const drop = () => {
        shown = false
        clearTimeout(timer)
        if (url) URL.revokeObjectURL(url)
        url = ''
      }
      const load = async () => {
        const blob = await photos.load(list, id).catch(() => null)
        if (blob && shown && !url) url = URL.createObjectURL(blob)
      }
      const io = new IntersectionObserver((entries) => {
        if (!entries.at(-1)!.isIntersecting) return drop()
        if (shown) return
        shown = true
        timer = setTimeout(load, 200) // not for those only scrolled past
      })
      io.observe(el)
      return () => {
        io.disconnect()
        drop()
      }
    }
  }
</script>

<img src={url || photo.thumb} alt="" draggable="false" {@attach sharpen(photo.id, listId)} />

<style>
  img {
    display: block;
    width: 100%;
    height: 100%;
    object-fit: cover;
  }
</style>
