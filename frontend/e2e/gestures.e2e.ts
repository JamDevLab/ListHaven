import { expect, test, type Page } from '@playwright/test'
import { drag, newList } from './helpers.js'

test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })

const title = (page: Page, name: string) => page.locator('h1').getByRole('button', { name })

test.beforeEach(async ({ page }) => {
  await page.addInitScript(() => {
    const buzzes: number[] = []
    Object.assign(window, { buzzes })
    navigator.vibrate = (p) => !!buzzes.push(Number(p))
  })
  await page.goto('/')
  await expect(title(page, 'Tasks')).toBeVisible()
})
const buzzes = (page: Page) => page.evaluate(() => (window as unknown as { buzzes: number[] }).buzzes.length)

async function addTask(page: Page, name: string) {
  await page.getByRole('button', { name: 'Add task' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: 'Add task' }).fill(name)
  await page.keyboard.press('Enter')
  await expect(page.locator('.slot', { hasText: name })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
}

test('pulling a window down closes it, a short pull does not', async ({ page }) => {
  await addTask(page, 'Milk')
  await page.getByRole('button', { name: 'Milk', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toBeVisible()
  await page.waitForTimeout(300) // slid in

  await drag(page, [200, 300], [200, 330], 300) // slow, so it is not a flick
  await page.waitForTimeout(300)
  await expect(dialog).toBeVisible()
  expect((await dialog.boundingBox())!.y).toBe(0)

  await drag(page, [200, 300], [200, 500])
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/list\/[^/]+$/)
})

for (const [how, close] of [
  ['pulled down', (page: Page) => drag(page, [200, 300], [200, 500])],
  ['left with the back button', (page: Page) => page.goBack()],
] as const) {
  test(`a text still being typed is saved when the details are ${how}`, async ({ page }) => {
    await addTask(page, 'Milk')
    await page.getByRole('button', { name: 'Milk', exact: true }).click()
    await page.waitForTimeout(300) // slid in
    await page.getByRole('textbox', { name: 'Note' }).fill('the blue one')
    await close(page)
    await expect(page.locator('dialog')).toHaveCount(0)
    await page.getByRole('button', { name: /^Milk/ }).click()
    await expect(page.getByRole('textbox', { name: 'Note' })).toHaveValue('the blue one')
  })
}

test('swiping over the top bar goes to the next list and back, but not to Today', async ({ page }) => {
  await page.getByRole('button', { name: 'Show lists' }).click()
  await newList(page, 'Shopping list')
  await expect(title(page, 'Shopping list')).toBeVisible()
  await expect(page.locator('aside')).toBeHidden() // slid out

  await drag(page, [150, 28], [260, 30])
  await expect(title(page, 'Tasks')).toBeVisible()
  const before = await buzzes(page)
  await drag(page, [150, 28], [260, 30]) // nothing before the first list
  expect(await buzzes(page)).toBe(before)
  await expect(title(page, 'Tasks')).toBeVisible()
  await page.goto('/#/today')
  await expect(title(page, 'Today')).toBeVisible()
  await drag(page, [260, 28], [150, 30])
  await expect(title(page, 'Tasks')).toBeVisible()

  // The add field at the bottom works too, and a swipe does not open the dialog.
  const add = (await page.locator('.add').boundingBox())!
  const y = add.y + add.height / 2
  await drag(page, [260, y], [150, y])
  await expect(title(page, 'Shopping list')).toBeVisible()
  await drag(page, [150, y], [260, y])
  await expect(title(page, 'Tasks')).toBeVisible()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await page.waitForTimeout(500) // Chrome sends no click for a tap right after a swipe
  await page.locator('.add').tap()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)

  await page.goto('/#/settings/general')
  await page.getByRole('checkbox', { name: /Swipe over the top bar/ }).uncheck()
  await page.goBack()
  await expect(title(page, 'Tasks')).toBeVisible()
  await drag(page, [260, 28], [150, 30])
  await page.waitForTimeout(300)
  await expect(title(page, 'Tasks')).toBeVisible()
})

test('ticking draws first, saves at once and vibrates unless turned off', async ({ page }) => {
  await addTask(page, 'Milk')
  await addTask(page, 'Bread')
  const before = await buzzes(page)
  await page.getByRole('checkbox', { name: 'Mark "Milk" as done' }).click()
  expect(await buzzes(page)).toBe(before + 1)
  await expect(page.locator('.fold')).toContainText('1')
  await expect(page.locator('.slot', { hasText: 'Milk' })).toHaveCount(0)

  await page.goto('/#/settings/general')
  await page.getByRole('checkbox', { name: /Vibrate/ }).uncheck()
  await page.goBack()
  await page.getByRole('checkbox', { name: 'Mark "Bread" as done' }).click()
  await expect(page.locator('.fold')).toContainText('2')
  expect(await buzzes(page)).toBe(before + 1)
})

test('holding a task and letting go offers the other lists; holding and dragging sorts', async ({ page }) => {
  await page.getByRole('button', { name: 'Show lists' }).click()
  await newList(page, 'Shopping list')
  await expect(page.locator('aside')).toBeHidden()
  await drag(page, [150, 28], [260, 30])
  await expect(title(page, 'Tasks')).toBeVisible()
  await addTask(page, 'Milk')
  await addTask(page, 'Bread')
  const middle = async (name: string): Promise<[number, number]> => {
    const b = (await page.locator('.slot', { hasText: name }).boundingBox())!
    return [150, b.y + b.height / 2]
  }
  const names = () => page.locator('.slot .ttl').allTextContents()
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', at?: [number, number]) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: at ? [{ x: at[0], y: at[1] }] : [] })
  const [first, second] = await names()

  const from = await middle(first)
  const to = await middle(second)
  await touch('touchStart', from)
  await page.waitForTimeout(500)
  for (let i = 1; i <= 5; i++) await touch('touchMove', [150, from[1] + ((to[1] + 10 - from[1]) * i) / 5])
  await touch('touchEnd')
  await expect.poll(names).toEqual([second, first])
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Also where nothing can be dragged: sorted by title.
  for (const [name, sorted] of [['Milk', false], ['Bread', true]] as const) {
    if (sorted) {
      await page.getByRole('button', { name: 'List menu' }).click()
      await page.getByRole('menuitemradio', { name: /title/i }).click()
      await page.keyboard.press('Escape')
      await expect(page.locator('.slot[data-drop-id]')).toHaveCount(0)
    }
    await touch('touchStart', await middle(name))
    await page.waitForTimeout(500)
    await touch('touchEnd')
    await page.getByRole('dialog').getByRole('button', { name: 'Shopping list' }).click()
    await expect(page.locator('.slot', { hasText: name })).toHaveCount(0)
    await expect(page).toHaveURL(/#\/list\/[^/]+$/) // the details did not open
  }
})
