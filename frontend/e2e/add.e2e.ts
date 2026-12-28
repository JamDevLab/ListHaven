import { devices, expect, test } from '@playwright/test'
import { drag } from './helpers.js'

const { defaultBrowserType: _, ...phone } = devices['Pixel 7']
test.use(phone)

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).first().click()
})

test('closing the add dialog asks only when something was entered', async ({ page }) => {
  const add = page.getByRole('dialog', { name: /^Add task/ })
  const ask = page.getByRole('dialog', { name: 'Discard what you entered?' })
  const input = add.getByRole('textbox', { name: 'Add task' })
  await input.fill('Half a thought')

  const pull = async () => {
    const box = (await add.boundingBox())!
    await drag(page, [box.x + 100, box.y + 20], [box.x + 100, box.y + 260])
  }
  const ways = [pull, () => page.keyboard.press('Escape'), () => add.getByRole('button', { name: 'Close' }).click(), () => page.mouse.click(100, 40), () => page.goBack()]
  for (const way of ways) {
    await way()
    await expect(ask).toBeVisible()
    await ask.getByRole('button', { name: 'Cancel' }).click()
    await expect(page.locator('dialog')).toHaveCount(1) // the question has faded out
    await expect(input).toHaveValue('Half a thought')
  }
  await pull()
  await ask.getByRole('button', { name: 'Discard' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)

  await page.getByRole('button', { name: 'Add task' }).first().click()
  await expect(input).toBeFocused() // an Escape before it is open goes nowhere
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('an added task is confirmed with undo, and the dialog can close after it', async ({ page }) => {
  const add = page.getByRole('dialog', { name: /^Add task/ })
  await add.getByRole('textbox', { name: 'Add task' }).fill('Bins')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  const toast = page.getByRole('status').filter({ hasText: 'Added "Bins"' })
  await expect(toast).toBeInViewport()
  expect((await toast.boundingBox())!.y).toBeLessThan((await add.boundingBox())!.y)
  await toast.getByRole('button', { name: 'Undo' }).click()
  await add.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: /^Bins/ })).toHaveCount(0)

  await page.goto('/#/settings/general')
  await page.reload()
  await page.getByRole('checkbox', { name: 'After adding a task, go straight on to the next one' }).uncheck()
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  await add.getByRole('textbox', { name: 'Add task' }).fill('Bins')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Bins/ })).toBeVisible()
})

test('the menu of the app icon opens a new task with a choice of the list, over what is open', async ({ page }) => {
  await expect(page.locator('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.evaluate(() => (location.hash = '#/add'))
  const add = page.getByRole('dialog', { name: /^Add task/ })
  await expect(add.getByRole('combobox', { name: 'List' })).toBeVisible()
  await add.getByRole('textbox', { name: 'Add task' }).fill('Bins')
  await page.evaluate(() => (location.hash = '#/add')) // chosen again: what was typed stays
  await expect(page.getByRole('dialog', { name: 'Discard' })).toHaveCount(0)
  await expect(add.getByRole('textbox', { name: 'Add task' })).toHaveValue('Bins')

  await page.goto('about:blank')
  await page.goto('/#/add')
  await add.getByRole('textbox', { name: 'Add task' }).fill('Milk')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Added "Milk"' })).toBeVisible()
  await page.goBack()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/#\/today$/)
})

test('text shared to the installed web app becomes a task, once', async ({ page }) => {
  await page.goto(`/?title=Bread+recipe&text=${encodeURIComponent('https://example.org/bread')}`)
  const add = page.getByRole('dialog', { name: /^Add task/ })
  await expect(add.getByRole('textbox', { name: 'Add task' })).toHaveValue('Bread recipe')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page).toHaveURL(/:\d+\/#\/today$/)
  await page.reload()
  await expect(page.getByText('Nothing is due today.')).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.goto('/')
  await page.getByRole('button', { name: /^Bread recipe/ }).click()
  await expect(page.getByRole('link', { name: /example\.org/ })).toBeVisible()
})
