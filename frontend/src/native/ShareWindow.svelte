<script lang="ts">
  // The window Android's share menu opens: the add dialog with a choice of the list. Every share gets a new page, so nothing is left over from the last one.
  import AddAnywhere from '../components/AddAnywhere.svelte'
  import Ask from '../components/Ask.svelte'

  interface Props {
    title: string
    note: string
    link?: string
    /** Set by a widget. */
    dueDate?: string
    list?: string
    onsaved: () => void
    onclose: () => void
  }
  let { title, note, link, dueDate, list, onsaved, onclose }: Props = $props()
</script>

<AddAnywhere initial={{ title, note, link, dueDate }} {list} onadded={onsaved} {onclose} />
<Ask />

<style>
  /* The other app shows through; Android dims it. */
  :global(html),
  :global(body) {
    background: transparent;
  }
  :global(dialog::backdrop) {
    background: none !important;
  }
  @media (max-width: 899px) {
    :global(dialog.dialog) {
      width: calc(100% - 16px);
      max-height: calc(100dvh - 24px);
      margin: auto 8px 8px;
      border-radius: 20px;
    }
  }
</style>
