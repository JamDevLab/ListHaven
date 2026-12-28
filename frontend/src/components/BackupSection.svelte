<script lang="ts">
  // Options → Backup: all lists as one file and back; in the Android app also a daily file in a folder the user picks.
  import { confirmDialog } from '../app/ask.svelte'
  import { db, route, tasks } from '../app/app.svelte'
  import { isApp } from '../app/server'
  import { createBackup, importBackup, NewerBackup, parseBackup, type Backup } from '../backup/backup'
  import type { BackupStatus } from '../backup/device'
  import { language, t } from '../i18n/i18n'

  let picker: HTMLInputElement
  let message = $state('')
  let busy = $state(false)

  const app = isApp()
  const native = () => import('../backup/device')
  let auto = $state<BackupStatus | null>(null)
  const refresh = async () => (auto = await (await native()).device.status())
  $effect(() => {
    if (app) refresh().catch(() => {})
  })

  /** Runs one action at a time and shows why it failed. */
  async function run(action: () => Promise<void>) {
    busy = true
    message = ''
    try {
      await action()
    } catch (e) {
      message = t('backup.failed', { reason: e instanceof Error ? e.message : String(e) })
    } finally {
      busy = false
    }
  }

  const save = () =>
    run(async () => {
      const { device, fileName } = await native()
      const data = JSON.stringify(await createBackup(db))
      if (app) {
        const { uri } = await device.createFile({ name: fileName() })
        if (!uri) return
        await device.writeFile({ uri, data })
      } else {
        // A link with `download` makes the browser save the data as a file.
        const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
        Object.assign(document.createElement('a'), { href: url, download: fileName() }).click()
        setTimeout(() => URL.revokeObjectURL(url), 60_000)
      }
      message = t('backup.saved')
    })

  const pick = () =>
    run(async () => {
      const file = picker.files?.[0]
      picker.value = '' // the same file can be picked again
      if (!file) return
      let backup: Backup
      try {
        backup = parseBackup(await file.text())
      } catch (e) {
        message = t(e instanceof NewerBackup ? 'backup.newer' : 'backup.notBackup')
        return
      }
      const date = backup.createdAt ? new Date(backup.createdAt).toLocaleString(language) : '?'
      const ok = await confirmDialog({
        title: t('backup.confirmTitle'),
        message: t('backup.confirmText', { date, lists: backup.lists.length, tasks: backup.tasks.length }),
        confirmLabel: t('import.confirm'),
      })
      if (!ok) return
      const added = await importBackup(db, backup)
      await tasks.remindDue()
      if (added[0]) route.openList(added[0])
      else message = t('backup.nothingNew')
    })

  const chooseFolder = () =>
    run(async () => {
      const { device, dailyBackup } = await native()
      const before = auto?.folder
      auto = await device.chooseFolder()
      if (auto.folder && (!before || auto.last === undefined)) await dailyBackup(db, device, new Date(), true)
      await refresh()
    })
  const turnOff = () =>
    run(async () => {
      await (await native()).device.forgetFolder()
      await refresh()
    })
</script>

<section aria-labelledby="o-backup">
  <h2 id="o-backup">{t('backup.title')}</h2>
  <input bind:this={picker} type="file" accept=".json,application/json" hidden onchange={pick} />
  <div class="buttons">
    <button class="btn" disabled={busy} onclick={save}>{t('backup.save')}</button>
    <button class="btn" disabled={busy} onclick={() => picker.click()}>{t('backup.restore')}</button>
  </div>
  <p class="hint">{t('backup.hint')}</p>
  {#if app && auto}
    <h3>{t('backup.auto')}</h3>
    {#if auto.folder}
      <p>
        {t('backup.folder', { folder: auto.folder })} ·
        {auto.last ? t('backup.last', { time: new Date(auto.last).toLocaleString(language) }) : t('backup.never')}
      </p>
    {/if}
    <div class="buttons">
      <button class="btn" disabled={busy} onclick={chooseFolder}>{t(auto.folder ? 'backup.changeFolder' : 'backup.chooseFolder')}</button>
      {#if auto.folder}<button class="btn" disabled={busy} onclick={turnOff}>{t('backup.turnOff')}</button>{/if}
    </div>
    <p class="hint">{t('backup.autoHint')}</p>
  {/if}
  {#if message}<p role="status">{message}</p>{/if}
</section>

<style>
  section {
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  h2,
  h3 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  h3 {
    margin: 16px 0 6px;
  }
  p {
    margin: 6px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .buttons {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  p + .buttons {
    margin-top: 8px;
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
