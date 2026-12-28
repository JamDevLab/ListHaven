// Renders the README, install-dialog and social-preview screenshots from the demo data (npm run dev + ?demo).
// Usage: cd frontend && node ../tools/make-screenshots.mjs   (needs Google Chrome)
import { createRequire } from 'node:module'
import { copyFileSync, mkdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const require = createRequire(root + 'frontend/package.json')
const { chromium } = require('@playwright/test')
const { createServer } = await import(require.resolve('vite'))

const server = await createServer({ root: root + 'frontend', server: { port: 5199, strictPort: true, host: '127.0.0.1' } })
await server.listen()
// Headless needs no window system; with WSLg's display set, Chrome tries its GPU and hangs.
const browser = await chromium.launch({ channel: 'chrome', env: { ...process.env, DISPLAY: '', WAYLAND_DISPLAY: '' } })

async function shots(locale, names, take) {
  const dir = `${root}docs/screenshots/${locale.slice(0, 2)}`
  mkdirSync(dir, { recursive: true })
  for (const [size, scheme] of [['wide', 'light'], ['narrow', 'dark']]) {
    // The narrow shape is that of the phones in make-social.mjs, which would cut off another one.
    const device = size === 'wide' ? { viewport: { width: 1280, height: 800 } } : { viewport: { width: 412, height: 836 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
    const page = await browser.newPage({ locale, colorScheme: scheme, ...device })
    await page.goto('http://127.0.0.1:5199/?demo')
    await page.getByRole('heading', { name: names.tasks }).waitFor()
    if (size === 'narrow') await page.locator('.hint button').click() // the tip about gestures
    await take(page, `${dir}/tasks-${size}-${scheme}.png`)
    if (size === 'narrow') await page.getByRole('button', { name: names.menu }).click()
    await page.getByText(names.shop, { exact: true }).first().click()
    await page.getByRole('heading', { name: names.shop }).waitFor()
    await take(page, `${dir}/shopping-${size}-${scheme}.png`)
    for (const [file, list] of Object.entries(names[size])) {
      if (size === 'narrow') await page.getByRole('button', { name: names.menu }).click()
      await page.getByText(list, { exact: true }).first().click()
      await page.getByRole('heading', { name: list }).waitFor()
      await take(page, `${dir}/${file}-${size}-${scheme}.png`)
    }
    if (size === 'narrow') {
      await page.getByRole('button', { name: names.menu }).click()
      await page.getByText(names.calendar, { exact: true }).first().click()
      await take(page, `${dir}/calendar-${size}-${scheme}.png`)
    }
    await page.close()
  }
}
const take = async (page, path) => {
  await page.waitForTimeout(600) // animations
  await page.screenshot({ path })
}
try {
  await shots('en-US', { tasks: 'Tasks', shop: 'Groceries', calendar: 'Calendar', menu: 'Show lists', wide: { board: 'Garden shed', media: 'Books & films', collection: 'Places to go' }, narrow: { routine: 'Morning routine', packing: 'Weekend trip', checklist: 'Before a holiday' } }, take)
  await shots('de-DE', { tasks: 'Aufgaben', shop: 'Einkauf', calendar: 'Kalender', menu: 'Listen anzeigen', wide: { board: 'Gartenhaus', media: 'Bücher & Filme', collection: 'Ausflugsziele' }, narrow: { routine: 'Morgenroutine', packing: 'Wochenendtrip', checklist: 'Vor dem Urlaub' } }, take)
  // The window in the social preview (make-social.mjs): the board, dark and sharp when shown small.
  const board = await browser.newPage({ locale: 'en-US', colorScheme: 'dark', viewport: { width: 960, height: 660 }, deviceScaleFactor: 2 })
  await board.goto('http://127.0.0.1:5199/?demo')
  await board.getByText('Garden shed', { exact: true }).first().click()
  await board.getByRole('heading', { name: 'Garden shed' }).waitFor()
  await take(board, `${root}docs/screenshots/en/board-social-dark.png`)
  // The browser's install dialog shows these (vite.config.ts).
  for (const [size, shot] of [['wide', 'wide-light'], ['narrow', 'narrow-dark']])
    copyFileSync(`${root}docs/screenshots/en/shopping-${shot}.png`, `${root}frontend/public/screenshot-${size}.png`)
} finally {
  await browser.close()
  await server.close()
}
