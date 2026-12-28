<script lang="ts">
  // Text with one entry per line, and below it what becomes of each line; every line can be ticked or left out.
  import { optionText, quantityText } from '../app/app.svelte'
  import { t } from '../i18n/i18n'
  import { clipboardText, isTaken, parseEntries, type Line, type Pasted } from '../import/text'
  import { decodeCsv, isCsv, parseCsvTasks } from '../import/csv'
  import type { FieldDef } from '../listtypes/listTypes'
  import { normalize } from '../listtypes/suggestions'
  import { linkHost } from '../tasks/link'
  import { dueLabel } from './format'
  import Dialog from './Dialog.svelte'
  import { unfold } from './motion'

  interface Props {
    value: Pasted
    /** Units of a list with quantities (see `parseLines`). */
    units?: readonly string[]
    /** The field for the kind of entry, in lists that have one. */
    kind?: FieldDef
    /** Normalized names that are open on the list. */
    open?: ReadonlySet<string>
    /** Label of the button that takes the entries over. */
    action: string
    /** Without an entry there is nothing to take over. */
    needed?: boolean
    onsave: (value: Pasted, lines: Line[]) => void
    onclose: () => void
  }
  let { value, units, kind, open, action, needed = false, onsave, onclose }: Props = $props()

  let text = $derived(value.text)
  let choice = $derived(value.choice)
  let wrong = $state('')
  const lines = $derived(parseEntries(text, units, kind))
  const taken = $derived(lines.filter((line) => isTaken(line, choice, open)))
  const about = (line: Line) =>
    [
      line.heading && t('paste.heading'),
      open?.has(normalize(line.title)) && t('paste.already'),
      quantityText(line.attrs ?? {}),
      typeof line.attrs?.kind === 'string' && optionText(kind, line.attrs.kind),
      line.dueDate && dueLabel(line.dueDate, line.dueTime).text,
      line.tags?.join(', '),
      typeof line.attrs?.link === 'string' && linkHost(line.attrs.link),
    ]
      .filter(Boolean)
      .join(' · ')

  /** The file's text goes into the field, so it can be changed there like pasted text. */
  async function pick(input: HTMLInputElement) {
    const file = input.files?.[0]
    input.value = '' // the same file can be picked again
    if (!file) return
    wrong = ''
    try {
      const read = decodeCsv(new Uint8Array(await file.arrayBuffer()))
      const { lists } = parseCsvTasks(read, file.name)
      // With a single column it looks like plain lines, whose first would be the heading.
      text = isCsv(read) ? read : lists.flatMap((l) => l.tasks.map((x) => x.title)).join('\n')
      choice = {}
    } catch {
      wrong = t('import.csvWrong', { file: file.name })
    }
  }

  function paste(e: ClipboardEvent & { currentTarget: HTMLTextAreaElement }) {
    const el = e.currentTarget
    const pasted = clipboardText(e.clipboardData)
    if (pasted === e.clipboardData?.getData('text/plain')) return // the browser does it, with its own undo
    e.preventDefault()
    el.setRangeText(pasted, el.selectionStart, el.selectionEnd, 'end')
    text = el.value
  }
</script>

<Dialog float title={t('newList.paste')} {onclose} width={440} unsaved={() => text !== value.text || choice !== value.choice}>
  <label>
    <span role="status">{t('newList.entries', { n: taken.length })}</span>
    <!-- Opened with text, the lines below matter more than the keyboard. -->
    <textarea rows={lines.length ? 4 : 8} bind:value={text} onpaste={paste} aria-label={t('newList.paste')} aria-describedby="paste-hint" data-autofocus={value.text ? undefined : ''}></textarea>
  </label>
  <p id="paste-hint">{t('newList.entriesHint')}</p>
  <!-- The file input stays hidden; the button opens its picker. -->
  <input type="file" accept=".csv,text/csv" hidden onchange={(e) => pick(e.currentTarget)} />
  <button type="button" class="secondary file" onclick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement).click()}>{t('paste.file')}</button>
  {#if wrong}<p role="alert">{wrong}</p>{/if}
  {#if lines.length}
    <ul transition:unfold>
      {#each lines as line (line.key)}
        {@const on = isTaken(line, choice, open)}
        {@const more = about(line)}
        <li>
          <label>
            <input type="checkbox" checked={on} onchange={(e) => (choice = { ...choice, [line.title]: e.currentTarget.checked })} />
            <span class={{ off: !on }}>{line.title}{#if more}<small>{more}</small>{/if}</span>
          </label>
        </li>
      {/each}
    </ul>
  {/if}
  {#snippet footer()}
    <div class="buttons">
      <button type="button" class="secondary" onclick={onclose}>{t('dialog.cancel')}</button>
      <button type="button" class="primary" disabled={needed && !taken.length} data-autofocus={value.text ? '' : undefined} onclick={() => onsave({ text, choice }, taken)}>{action}</button>
    </div>
  {/snippet}
</Dialog>

<style>
  label {
    display: grid;
    gap: 6px;
    font-size: 13px;
    color: var(--muted);
  }
  p {
    margin: 8px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  textarea {
    width: 100%;
    max-height: 45dvh;
    padding: 10px 12px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: var(--bg);
    font: inherit;
    font-size: 16px;
    color: var(--ink);
    resize: none;
  }
  ul {
    margin: 12px 0 0;
    padding: 0;
    list-style: none;
  }
  li label {
    display: flex;
    align-items: center;
    gap: 10px;
    min-height: 44px;
    font-size: 15px;
    color: var(--ink);
    cursor: pointer;
  }
  li input {
    flex: none;
    width: 18px;
    height: 18px;
    accent-color: var(--accent);
  }
  li span {
    min-width: 0;
    overflow-wrap: anywhere;
    transition: color 0.2s;
  }
  .off {
    color: var(--muted);
  }
  small {
    display: block;
    font-size: 12px;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    justify-content: flex-end;
    gap: 8px;
  }
  button {
    padding: 9px 16px;
    border: 0;
    border-radius: 10px;
    font-weight: 600;
    cursor: pointer;
  }
  button:disabled {
    opacity: 0.4;
    cursor: default;
  }
  .secondary {
    background: var(--tile);
  }
  .file {
    margin-top: 10px;
  }
  .primary {
    background: var(--accent);
    color: var(--on-accent);
  }
</style>
