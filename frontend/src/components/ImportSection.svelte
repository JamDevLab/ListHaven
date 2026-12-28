<script lang="ts">
  // Options → Import: a Google Takeout Tasks.json or CSV files become new lists on this device (and sync from there).
  import { confirmDialog } from '../app/ask.svelte'
  import { db, route, tasks, text } from '../app/app.svelte'
  import { LOCAL_USER } from '../db/db'
  import { t } from '../i18n/i18n'
  import { decodeCsv, parseCsvTasks } from '../import/csv'
  import { parseGoogleTasks } from '../import/googleTasks'
  import { builtinListTypes } from '../listtypes/builtin'
  import { writePlan, type ImportPlan } from '../import/plan'

  const SOURCES = [
    { id: 'google', accept: '.json,application/json', read: async (file: File) => parseGoogleTasks(JSON.parse(await file.text())) },
    { id: 'csv', accept: '.csv,text/csv', read: async (file: File) => parseCsvTasks(decodeCsv(new Uint8Array(await file.arrayBuffer())), file.name, new Date(), builtinListTypes.find((lt) => lt.id === listType)?.fields.find((f) => f.key === 'kind')) },
  ] as const
  type Source = (typeof SOURCES)[number]

  let listType = $state('todo')
  let message = $state<{ source: string; text: string } | null>(null)

  async function pick(input: HTMLInputElement, { id, read }: Source) {
    const files = [...(input.files ?? [])]
    input.value = '' // the same file can be picked again
    message = null
    if (!files.length) return
    const plans: ImportPlan[] = []
    for (const file of files) {
      try {
        plans.push(await read(file))
      } catch {
        message = { source: id, text: t(`import.${id}Wrong`, { file: file.name }) }
        return
      }
    }
    const sum = (key: 'lists' | 'tasks') => plans.reduce((n, p) => n + p.report[key], 0)
    // Field names only (no task texts): what a real export has that the importer leaves out.
    for (const { report } of plans) if (Object.keys(report.unmapped).length) console.info('Import: fields not imported', report.unmapped)
    const ok = await confirmDialog({
      title: t('import.confirmTitle'),
      message: t('import.confirmText', { lists: sum('lists'), tasks: sum('tasks') }),
      confirmLabel: t('import.confirm'),
    })
    if (!ok) return
    // Opening the first imported list is the confirmation.
    const listIds = await writePlan(db, { lists: plans.flatMap((p) => p.lists) }, LOCAL_USER, id === 'csv' ? { listType } : {})
    await tasks.remindDue()
    if (listIds[0]) route.openList(listIds[0])
  }
</script>

<section aria-labelledby="o-import">
  <h2 id="o-import">{t('import.title')}</h2>
  {#each SOURCES as source (source.id)}
    <div class="source">
      <!-- A real file input stays hidden; the button opens its picker, so it looks like the other buttons. -->
      <input type="file" accept={source.accept} multiple={source.id === 'csv'} hidden onchange={(e) => pick(e.currentTarget, source)} />
      <button class="btn" onclick={(e) => (e.currentTarget.previousElementSibling as HTMLInputElement).click()}>{t(`import.${source.id}`)}</button>
      {#if source.id === 'csv'}
        <label>{t('import.as')}
          <select bind:value={listType}>
            {#each builtinListTypes as lt (lt.id)}<option value={lt.id}>{text(lt.name)}</option>{/each}
          </select>
        </label>
      {/if}
      <p class="hint">{t(`import.${source.id}Hint`)}</p>
      {#if message?.source === source.id}<p role="status">{message.text}</p>{/if}
    </div>
  {/each}
</section>

<style>
  section {
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  p {
    margin: 6px 0 0;
  }
  .source + .source {
    margin-top: 16px;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  label {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 8px;
    margin-top: 10px;
    font-size: 14px;
  }
  select {
    height: 36px;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    font-size: 16px;
    color: var(--ink);
  }
  .btn {
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover {
      background: var(--tile);
    }
  }
</style>
