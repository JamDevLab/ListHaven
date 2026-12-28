import { expect, test, type Page } from '@playwright/test'
import { newList } from './helpers.js'

const day = (ahead: number) => {
  const d = new Date()
  d.setDate(d.getDate() + ahead)
  return d.toLocaleDateString('sv')
}

/** Tasks in the first list and in a new packing list, written straight into IndexedDB. */
async function fill(page: Page) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  const listIdOf = () => decodeURIComponent(new URL(page.url()).hash.split('/')[2])
  const first = listIdOf()
  await newList(page, 'Packing list')
  await expect(page.getByRole('heading', { name: 'Packing list' })).toBeVisible()
  const second = listIdOf()
  const rows = [
    { id: 'late', listId: first, title: 'Pay rent', dueDate: day(-2) },
    { id: 'now', listId: second, title: 'Passport', dueDate: day(0), note: 'in the blue drawer' },
    { id: 'sub', listId: first, parentId: 'plan', title: 'Book the café', dueDate: day(3) },
    { id: 'plan', listId: first, title: 'Plan party' },
    { id: 'far', listId: first, title: 'Tax', dueDate: day(20) },
  ]
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('listhaven')
        open.onsuccess = () => {
          const tx = open.result.transaction('tasks', 'readwrite')
          rows.forEach((r, i) => tx.objectStore('tasks').put({ parentId: null, done: false, position: `a${i}`, attrs: {}, ...r }))
          tx.oncomplete = () => (open.result.close(), resolve())
        }
      }),
    rows,
  )
  await page.reload()
}

test('Today shows what is due in all lists', async ({ page }) => {
  await fill(page)
  await page.getByRole('complementary').getByRole('button', { name: 'Today 2' }).click()
  const today = page.getByRole('region', { name: 'Today' })
  await expect(today.locator('.ttl')).toHaveText(['Pay rent', 'Passport', 'Book the café'])
  await expect(today.getByText('Tasks › Plan party')).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/today.png' })

  await today.getByRole('button', { name: 'Next 7 days (1)' }).click()
  await expect(today.locator('.ttl')).toHaveText(['Pay rent', 'Passport'])
  await page.reload()
  await expect(today.locator('.ttl')).toHaveText(['Pay rent', 'Passport'])

  await today.getByRole('checkbox', { name: 'Mark "Pay rent" as done' }).click()
  await expect(today.locator('.ttl')).toHaveText(['Passport'])
  await expect(page.getByRole('complementary').getByRole('button', { name: 'Today 1' })).toBeVisible()

  // Details open on top and lead back here.
  await today.getByRole('button', { name: /^Passport/ }).click()
  await expect(page.getByRole('dialog', { name: 'Packing list' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(today).toBeVisible()
})

test('search finds titles and notes in every list, also on a phone and offline', async ({ page, context }) => {
  await fill(page)
  await page.setViewportSize({ width: 390, height: 800 })
  await context.setOffline(true)
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  const box = page.getByRole('searchbox', { name: 'Search all lists' })
  await expect(box).toBeFocused()
  await box.fill('cafe')
  await expect(page.locator('.ttl')).toHaveText(['Book the café'])
  await box.fill('BLUE pass')
  await expect(page.locator('.ttl')).toHaveText(['Passport'])
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/search.png' })
  await page.locator('.ttl').click()
  await page.getByRole('dialog', { name: 'Packing list' }).getByRole('button', { name: 'Back' }).click()
  await expect(box).toHaveValue('BLUE pass')
  // Only one list, without a text: all of its tasks.
  await box.fill('')
  await page.getByRole('combobox', { name: 'List' }).selectOption('Packing list')
  await expect(page.locator('.ttl')).toHaveText(['Passport'])
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/search-list.png' })
  await box.fill('cafe')
  await expect(page.locator('.ttl')).toHaveCount(0)
  await page.getByRole('combobox', { name: 'List' }).selectOption('All lists')
  await expect(page.locator('.ttl')).toHaveText(['Book the café'])
  await box.fill('nothing like this')
  await expect(page.getByText('Nothing found')).toBeVisible()
})
