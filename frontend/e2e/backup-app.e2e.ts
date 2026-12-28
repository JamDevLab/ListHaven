import { chromium, expect, test, type Page } from '@playwright/test'

// The Android app's side of the automatic backup: the built app at the app's own origin, with a stand-in for the native plugin.
async function openApp(page: Page, folder?: string, broken = false) {
  await page.route('https://localhost/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) return route.abort()
    // Not route.fetch(): a reload throws its response away before it can be passed on.
    const file = await fetch(`http://127.0.0.1:4173${url.pathname}`)
    await route.fulfill({ status: file.status, contentType: file.headers.get('content-type') ?? undefined, body: Buffer.from(await file.arrayBuffer()) })
  })
  await page.addInitScript(
    ({ folder, broken }) => {
      const state: { folder?: string; last?: number } = { folder }
      const written: { name: string; data: string }[] = []
      const native: Record<string, (o: { name: string; data: string }) => unknown> = {
        status: () => ({ ...state }),
        chooseFolder: () => ({ ...Object.assign(state, { folder: 'Backups', last: undefined }) }),
        forgetFolder: () => void delete state.folder,
        writeDaily: (file) => {
          if (broken) throw new Error('gone')
          written.push(file)
          state.last = Date.now()
        },
        createFile: () => ({ uri: 'content://picked' }),
        writeFile: (file) => void written.push(file),
      }
      Object.assign(window, {
        written,
        androidBridge: {},
        Capacitor: {
          PluginHeaders: [{ name: 'Backup', methods: Object.keys(native).map((name) => ({ name, rtype: 'promise' })) }],
          nativePromise: async (_plugin: string, method: string, options: { name: string; data: string }) => native[method](options),
        },
      })
    },
    { folder, broken },
  )
  await page.goto('https://localhost/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
}
const written = (page: Page) => page.evaluate(() => (window as unknown as { written: { name?: string; data: string }[] }).written)

async function addTask(page: Page) {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Add task' }).fill('Water plants')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-task-id]', { hasText: 'Water plants' })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
}

test('app: choosing a folder writes the first backup, saving picks a place, turning off stops it', async ({ page }) => {
  await openApp(page)
  await addTask(page)
  await page.keyboard.press(',')
  await page.getByRole('button', { name: /^Backup/ }).click()
  const section = page.getByRole('region', { name: 'Backup' })
  await section.getByRole('button', { name: 'Choose folder' }).click()
  await expect(section).toContainText(/Folder: Backups\s*·\s*last backup \d/)
  expect((await written(page)).map((f) => [f.name?.slice(0, 10), f.data.includes('Water plants')])).toEqual([['listhaven-', true]])

  await section.getByRole('button', { name: 'Save backup' }).click()
  await expect(section.getByRole('status')).toHaveText('Backup saved.')
  expect(await written(page)).toHaveLength(2)

  await section.getByRole('button', { name: 'Turn off' }).click()
  await expect(section).not.toContainText('Folder: Backups')
})

test('app: the daily backup runs at the start, and a failed one is reported', async ({ page, context }) => {
  await openApp(page, 'Backups')
  await addTask(page)
  await page.reload()
  await expect.poll(async () => (await written(page)).length).toBe(1)

  const next = await context.newPage()
  await openApp(next, 'Backups', true)
  await next.getByRole('dialog').getByRole('button', { name: 'Open options' }).click()
  await expect(next.getByRole('region', { name: 'Backup' })).toContainText('no backup yet')
})

test('app: a long list shows a scrollbar that takes no room from the rows', async () => {
  const { channel, baseURL } = test.info().project.use
  const browser = await chromium.launch({ channel, ignoreDefaultArgs: ['--hide-scrollbars'] })
  try {
    const page = await browser.newPage({ baseURL, viewport: { width: 390, height: 640 }, locale: 'en-US', isMobile: true, hasTouch: true })
    await openApp(page)
    await page.getByRole('button', { name: 'Add task' }).click()
    const title = page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })
    for (let i = 1; i <= 25; i++) {
      await title.fill(`Task ${i}`)
      await title.press('Enter')
    }
    await expect(page.locator('.col .row')).toHaveCount(25)
    const { bar, right, left } = await page.locator('.col > .body').evaluate((body: HTMLElement) => {
      const row = body.querySelector('.row')!.getBoundingClientRect()
      return { bar: body.offsetWidth - body.clientWidth, left: row.left, right: body.offsetWidth - row.right }
    })
    expect(bar).toBe(4)
    expect(right).toBe(left)
  } finally {
    await browser.close()
  }
})
