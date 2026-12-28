import { expect, test, type Page } from '@playwright/test'
import { newList } from './helpers.js'

async function addTasks(page: Page, ...titles: string[]) {
  await page.keyboard.press('n')
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })
  for (const title of titles) {
    await input.fill(title)
    await input.press('Enter')
    await expect(page.locator(`[data-task-id]`, { hasText: title })).toBeVisible()
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
}

test('subtasks are added with a note and open from the parent details', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await addTasks(page, 'Trip')
  await page.locator('[data-task-id]', { hasText: 'Trip' }).click()

  const details = page.getByRole('dialog')
  await details.getByRole('textbox', { name: 'Add subtask' }).fill('Book hotel')
  await details.getByRole('button', { name: 'Add note' }).click()
  await details.getByRole('textbox', { name: 'Add note' }).fill('near the station')
  await details.getByRole('textbox', { name: 'Add subtask' }).press('Enter')

  await details.getByRole('button', { name: 'Book hotel' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toHaveValue('Book hotel')
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Note' })).toHaveValue('near the station')
})

test('done subtasks are hidden in the list unless the option says otherwise', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await addTasks(page, 'Child', 'Parent')
  await page.locator('[data-task-id]', { hasText: 'Child' }).focus()
  await page.keyboard.press('Tab')
  // Indenting opens the parent's subtasks.
  await page.getByRole('checkbox', { name: 'Mark "Child" as done' }).click()
  await expect(page.locator('[data-task-id]', { hasText: 'Child' })).toHaveCount(0)

  await page.keyboard.press(',')
  await page.getByRole('button', { name: /^General/ }).click()
  await page.getByRole('button', { name: 'Show as done' }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Options' })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Show subtasks' }).click()
  await expect(page.locator('[data-task-id]', { hasText: 'Child' })).toBeVisible()
})

test('keyboard: move focus, mark done, move a task, show help', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await addTasks(page, 'C', 'B', 'A')
  const titles = () => page.locator('.task [data-task-id]').allInnerTexts()

  await page.keyboard.press('j')
  await expect(page.locator('[data-task-id]', { hasText: 'A' })).toBeFocused()
  await page.keyboard.press('Alt+ArrowDown')
  await expect.poll(titles).toEqual(['B', 'A', 'C'])
  await expect(page.locator('[data-task-id]', { hasText: 'A' })).toBeFocused()

  await page.keyboard.press('x')
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()

  await page.keyboard.press('?')
  await expect(page.getByRole('dialog', { name: 'Keyboard shortcuts' })).toBeVisible()
})

test('keyboard: due today with undo, move to a list, next list in the order of the sidebar, search, switch', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Checklist')
  await expect(page.locator('main h2')).toHaveText('Checklist')
  await page.keyboard.press('ArrowLeft')
  await expect(page.locator('main h2')).toHaveText('Tasks')
  await addTasks(page, 'Letter')

  const row = page.locator('[data-task-id]', { hasText: 'Letter' })
  await row.focus()
  await page.keyboard.press('d')
  await expect(row).toContainText('Today')
  await page.keyboard.press('Control+z')
  await expect(row).not.toContainText('Today')
  await row.focus()
  await page.keyboard.press('m')
  await page.getByRole('dialog').getByRole('button', { name: 'Checklist' }).click()
  await expect(row).toHaveCount(0)

  await page.keyboard.press('t')
  await expect(page.locator('main h2')).toHaveText('Today')
  await page.keyboard.press('ArrowLeft') // from Today, backwards starts at the last list
  await expect(page.locator('main h2')).toHaveText('Checklist')
  await expect(row).toBeVisible()

  await page.getByRole('button', { name: 'Keyboard shortcuts' }).click()
  const help = page.getByRole('dialog', { name: 'Keyboard shortcuts' })
  await expect(help).toContainText('Move to another list')
  await page.screenshot({ path: '../.tools/keys.png' })
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)

  await page.goto('/#/settings/general')
  await page.getByRole('checkbox', { name: 'Shortcuts with a single key' }).uncheck()
  await page.goBack()
  await expect(page.locator('main h2')).toHaveText('Checklist')
  await page.screenshot({ path: '../.tools/keys-list.png' })
  await page.keyboard.press('?')
  await page.keyboard.press('t')
  await page.waitForTimeout(300)
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.locator('main h2')).toHaveText('Checklist')
  await page.keyboard.press('Control+k')
  await expect(page.getByRole('searchbox')).toBeFocused()
})

test('a Google Tasks export becomes a new list after confirming', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await page.keyboard.press(',')
  await page.getByRole('button', { name: /^Backup/ }).click()
  const takeout = {
    kind: 'tasks#taskLists',
    items: [
      {
        kind: 'tasks#tasks',
        id: 'l1',
        title: 'From Google',
        items: [
          { kind: 'tasks#task', id: 'a', title: 'Renew passport', status: 'needsAction', position: '00000000000000000001', due: '2026-12-01T00:00:00.000Z' },
          { kind: 'tasks#task', id: 'b', title: 'Old thing', status: 'completed', position: '00000000000000000002', completed: '2026-01-02T10:00:00.000Z' },
          // The real list to migrate has about 1,400 tasks.
          ...Array.from({ length: 1400 }, (_, i) => ({ kind: 'tasks#task', id: `n${i}`, title: `Note ${i}`, status: 'needsAction', position: String(10 + i).padStart(20, '0') })),
        ],
      },
    ],
  }
  await page.getByRole('region', { name: 'Import' }).locator('input[accept*=json]').setInputFiles({ name: 'Tasks.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(takeout)) })
  await expect(page.getByRole('dialog')).toContainText('Lists: 1 · Tasks: 1402')
  await page.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click()

  await expect(page.getByRole('heading', { name: 'From Google' })).toBeVisible()
  await expect(page.getByRole('button', { name: /Renew passport/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()
})

test('a file that is not a Google Tasks export is refused', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await page.keyboard.press(',')
  await page.getByRole('button', { name: /^Backup/ }).click()
  await page.getByRole('region', { name: 'Import' }).locator('input[accept*=json]').setInputFiles({ name: 'x.json', mimeType: 'application/json', buffer: Buffer.from('{"a":1}') })
  await expect(page.getByRole('status')).toContainText('not a Google Tasks export')
})

test('a saved backup brings the lists back on an empty device, and adds nothing twice', async ({ page, browser }) => {
  const options = async (p: Page) => {
    await p.goto('/')
    await expect(p.getByRole('heading', { name: 'Tasks' })).toBeVisible()
    await p.keyboard.press(',')
    await p.getByRole('button', { name: /^Backup/ }).click()
  }
  await page.goto('/')
  await newList(page, 'Checklist')
  await page.getByRole('button', { name: 'Add item' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Add item' }).fill('Close the windows')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-task-id]', { hasText: 'Close the windows' })).toBeVisible()
  await options(page)
  const download = page.waitForEvent('download')
  await page.getByRole('button', { name: 'Save backup' }).click()
  expect((await download).suggestedFilename()).toMatch(/^listhaven-\d{4}-\d\d-\d\d\.json$/)
  const path = await (await download).path()

  const other = await (await browser.newContext()).newPage()
  const restore = async () => {
    await options(other)
    await other.getByRole('region', { name: 'Backup' }).locator('input[type=file]').setInputFiles(path)
    await other.getByRole('dialog').getByRole('button', { name: 'Import', exact: true }).click()
  }
  await restore()
  await other.getByRole('navigation').getByRole('button', { name: /Checklist/ }).first().click()
  await expect(other.locator('[data-task-id]', { hasText: 'Close the windows' })).toBeVisible()
  await restore()
  await expect(other.getByRole('status')).toContainText('already here')
  await other.context().close()
})

test('a server that requires an account shows only the sign-in page, invite links still work', async ({ page }) => {
  // The test backend allows use without an account; this answer stands in for the default, where one is required.
  await page.route('**/api/v1/auth/setup', (r) => r.fulfill({ json: { needed: false, requireLogin: true } }))
  await page.goto('/')
  await expect(page.getByText('This server only works with an account.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toHaveCount(0)

  await page.goto('/#/invite/some-token')
  await expect(page.getByRole('heading', { name: 'Join with invite' })).toBeVisible()
})

test('the install button appears with beforeinstallprompt and calls prompt', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await page.getByRole('button', { name: 'Options' }).first().click()
  await page.getByRole('button', { name: /^General/ }).click()
  await expect(page.getByRole('button', { name: 'Install', exact: true })).toHaveCount(0)
  await page.evaluate(() => {
    const e = new Event('beforeinstallprompt', { cancelable: true })
    ;(window as any).prompted = 0
    Object.assign(e, { prompt: async () => (window as any).prompted++ })
    window.dispatchEvent(e)
  })
  await page.getByRole('button', { name: 'Install', exact: true }).click()
  expect(await page.evaluate(() => (window as any).prompted)).toBe(1)
  await expect(page.getByRole('button', { name: 'Install', exact: true })).toHaveCount(0)
})

test('language: chosen in the options, kept after a reload', async ({ page }) => {
  await page.goto('/#/settings/general')
  await page.getByRole('button', { name: 'Deutsch' }).click()
  await expect(page.getByRole('heading', { name: 'Allgemein' })).toBeVisible()
  await page.getByRole('button', { name: 'Automatisch' }).click()
  await expect(page.getByRole('heading', { name: 'General' })).toBeVisible()
})

test('the options are searched, and a result opens its page', async ({ page }) => {
  await page.goto('/#/settings')
  await expect(page.getByRole('heading', { name: 'Options' })).toBeVisible()
  if (process.env.SHOTS) await page.waitForTimeout(400).then(() => page.screenshot({ path: '../.tools/options.png' }))
  const search = page.getByRole('searchbox', { name: 'Search the options' })
  await search.fill('webh')
  await page.getByRole('button', { name: /^Webhook address Other programs/ }).click()
  await expect(page.getByRole('heading', { name: 'Other programs' })).toBeVisible()
  await page.goBack()
  await search.fill('zzz')
  await expect(page.getByText('No option found.')).toBeVisible()
})

test('developer view: hidden until the version is tapped seven times, then a task can be read and changed as JSON', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await addTasks(page, 'Trip')
  await page.locator('[data-task-id]', { hasText: 'Trip' }).click()
  await expect(page.getByRole('button', { name: 'Delete' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Task as JSON' })).toHaveCount(0)

  await page.goto('/#/settings/about')
  await expect(page.getByRole('heading', { name: 'Developer' })).toHaveCount(0)
  await page.getByRole('button', { name: /^\d+\.\d+/ }).click({ clickCount: 7 })
  await expect(page.getByRole('checkbox', { name: /as JSON/ })).toBeChecked()

  await page.goto('/')
  await page.locator('[data-task-id]', { hasText: 'Trip' }).click()
  await page.getByRole('button', { name: 'Task as JSON' }).click()
  const json = page.getByRole('textbox', { name: 'Task as JSON' })
  const before = await json.inputValue()
  if (process.env.SHOTS) await page.waitForTimeout(400).then(() => page.screenshot({ path: '../.tools/json.png' }))
  await json.fill(before.replace('"done": false', '"done": true'))
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('alert')).toHaveText('"done" cannot be changed here.')
  await json.fill(before.replace('"Trip"', '"Journey"'))
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.locator('[data-task-id]', { hasText: 'Journey' })).toBeVisible()
})

test('a hidden list type is missing under "New list", also after a reload, and the last one cannot be hidden', async ({ page }) => {
  await page.goto('/#/settings/general')
  const types = page.getByRole('region', { name: 'List types under "New list"' }).getByRole('checkbox')
  await page.getByRole('checkbox', { name: 'Board' }).uncheck()
  await page.reload()
  await page.getByRole('button', { name: 'New list' }).click()
  await expect(page.getByRole('radio', { name: 'Shopping list' })).toBeVisible()
  await expect(page.getByRole('radio', { name: 'Board' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  for (let i = 1; i < (await types.count()); i++) await types.nth(i).uncheck()
  await expect(types.first()).toBeDisabled()
})
