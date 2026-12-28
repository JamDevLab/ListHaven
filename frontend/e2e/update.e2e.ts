import { appendFileSync, readFileSync, writeFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'

// A changed service worker is a new version of the app.
test.describe.configure({ mode: 'serial' })
const SW = 'dist/sw.js'
let original: string
test.beforeAll(() => void (original = readFileSync(SW, 'utf8')))
test.afterAll(() => writeFileSync(SW, original))

/** Opens the app under the control of its service worker and marks the page, so a reload shows. */
async function open(page: Page) {
  await page.goto('/')
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await page.evaluate(() => ((window as { mark?: boolean }).mark = true))
}
/** Publishes a new version and waits until it is ready in this page. */
async function publish(page: Page) {
  appendFileSync(SW, `\n// ${Date.now()}\n`)
  await page.evaluate(async () => void (await (await navigator.serviceWorker.getRegistration())!.update()))
}
const reloaded = (page: Page) => page.evaluate(() => !(window as { mark?: boolean }).mark).catch(() => false)
const waits = (page: Page) => page.evaluate(async () => !!(await navigator.serviceWorker.getRegistration())!.waiting)
const hide = (page: Page) =>
  page.evaluate(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  })
const told = (page: Page) => page.getByText('ListHaven has been updated.')

test('an unused page loads a new version by itself, says so, and does it once', async ({ page }) => {
  await open(page)
  await publish(page)
  await expect.poll(() => reloaded(page)).toBe(true)
  await expect(told(page)).toBeVisible()
  await page.evaluate(() => ((window as { mark?: boolean }).mark = true))
  await expect(told(page)).toHaveCount(0, { timeout: 8_000 })
  expect(await reloaded(page)).toBe(false)
  await expect(page.getByText('A new version is ready.')).toHaveCount(0)
})

test('a page in use waits, also in the background while text is typed', async ({ page }) => {
  await open(page)
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Add task' }).fill('Half typed')
  await publish(page)
  await expect.poll(() => waits(page)).toBe(true)
  await hide(page)
  await page.waitForTimeout(6_000) // longer than the page takes between two looks
  expect(await reloaded(page)).toBe(false)
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })).toHaveValue('Half typed')

  await page.keyboard.press('Escape')
  await page.getByRole('button', { name: 'Discard' }).click()
  await expect.poll(() => reloaded(page), { timeout: 10_000 }).toBe(true)
  await expect(told(page)).toBeVisible()
})

test('a page in use says at once that a new version is ready, and loads it on request', async ({ page }) => {
  await open(page)
  await page.mouse.move(200, 200)
  await publish(page)
  await expect(page.getByText('A new version is ready.')).toBeVisible({ timeout: 3_000 })
  expect(await reloaded(page)).toBe(false)
  await page.getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => reloaded(page)).toBe(true)
})

test('after "Later" it stays quiet and loads as soon as the page is left', async ({ page }) => {
  await open(page)
  await page.mouse.move(200, 200)
  await publish(page)
  await page.getByRole('button', { name: 'Later' }).click()
  await page.waitForTimeout(2_500) // more than one look
  await expect(page.getByText('A new version is ready.')).toHaveCount(0)
  expect(await reloaded(page)).toBe(false)
  await hide(page)
  await expect.poll(() => reloaded(page)).toBe(true)
})

test('a second tab in use is not reloaded by the first, and asks once its window is closed', async ({ page, context }) => {
  const used = await context.newPage()
  await open(used)
  await used.getByRole('button', { name: 'Add task' }).first().click()
  await open(page)
  await publish(page)
  await expect.poll(() => reloaded(page)).toBe(true)
  await used.waitForTimeout(1_500)
  expect(await reloaded(used)).toBe(false)
  await expect(used.getByText('A new version is ready.')).toHaveCount(0)
  await used.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await used.getByRole('button', { name: 'Reload' }).click()
  await expect.poll(() => reloaded(used)).toBe(true)
})
