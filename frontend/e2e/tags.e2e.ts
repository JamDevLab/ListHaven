import { expect, test } from '@playwright/test'

test('tags: create, colour, set, search, delete', async ({ page }) => {
  await page.goto('/')
  const openSettings = async () => {
    await page.getByRole('button', { name: 'List menu' }).click()
    await page.getByRole('menuitem', { name: 'List settings' }).click()
    await page.getByRole('button', { name: /^Tags/ }).click()
  }
  const settings = page.getByRole('dialog', { name: 'Tags' })
  const closeSettings = async () => {
    await settings.getByRole('button', { name: 'Close' }).click()
    await page.getByRole('dialog', { name: 'List settings' }).getByRole('button', { name: 'Close' }).click()
  }

  await openSettings()
  for (const name of ['Bug', 'Ready for prod', 'bug']) {
    await settings.getByRole('textbox', { name: 'New tag' }).fill(name)
    await settings.getByRole('textbox', { name: 'New tag' }).press('Enter')
  }
  await expect(settings.getByRole('textbox', { name: 'Tag name' })).toHaveCount(2) // the same name twice is refused
  await settings.getByRole('button', { name: 'Colour of Ready for prod' }).click()
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/tags-settings.png' })
  await settings.getByRole('button', { name: 'Green' }).click()
  await closeSettings()

  // Add one task with a tag and one without.
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const add = page.getByRole('dialog')
  await add.getByRole('button', { name: 'Bug' }).click()
  for (const title of ['Crash on start', 'Write docs']) {
    await add.getByRole('textbox', { name: 'Add task' }).fill(title)
    await page.keyboard.press('Enter')
    await expect(page.getByRole('button', { name: new RegExp(`^${title}`) })).toBeVisible()
  }
  await add.getByRole('button', { name: 'Close' }).click()
  const row = (title: string) => page.locator('.task', { hasText: title })
  await expect(row('Crash on start').locator('.tag')).toHaveText(['Bug'])
  await expect(row('Write docs').locator('.tag')).toHaveCount(0)

  // A second tag in the task details.
  await page.getByRole('button', { name: /^Crash on start/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Ready for prod' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(row('Crash on start').locator('.tag')).toHaveText(['Bug', 'Ready for prod'])
  await expect(row('Crash on start').locator('.tag').nth(1)).toHaveAttribute('data-color', 'green')

  // At the end of the row in a wide window, below the title on a phone.
  const box = async (sel: string) => (await row('Crash on start').locator(sel).first().boundingBox())!
  expect((await box('.tag')).x).toBeGreaterThan((await box('.ttl > span')).x + (await box('.ttl > span')).width)
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/tags-list.png' })

  // The search filters by tags, alone and together with a text.
  await page.getByRole('button', { name: 'Search all lists' }).click()
  const filter = page.getByRole('group', { name: 'Filter by tag' })
  await filter.getByRole('button', { name: 'Ready for prod' }).click()
  await expect(page.locator('.ttl')).toHaveText(['Crash on start'])
  await page.getByRole('searchbox').fill('docs')
  await expect(page.locator('.ttl')).toHaveCount(0)
  await filter.getByRole('button', { name: 'Ready for prod' }).click()
  await expect(page.locator('.ttl')).toHaveText(['Write docs'])
  await page.getByRole('searchbox').fill('')
  await filter.getByRole('button', { name: 'Bug' }).click()
  await expect(page.locator('.ttl')).toHaveText(['Crash on start'])
  if (process.env.SHOTS) await page.waitForTimeout(400)
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/tags-search.png' })
  await page.goBack()

  await page.emulateMedia({ colorScheme: 'dark' })
  await page.setViewportSize({ width: 390, height: 700 })
  expect((await box('.tag')).y).toBeGreaterThan((await box('.ttl > span')).y + 10)
  if (process.env.SHOTS) {
    await page.waitForTimeout(500)
    await page.screenshot({ path: '../.tools/tags-phone.png' })
  }
  await page.setViewportSize({ width: 1280, height: 800 })

  // Deleting a tag keeps the tasks.
  await openSettings()
  await settings.getByRole('button', { name: 'Delete tag Bug' }).click()
  await page.getByRole('dialog', { name: 'Delete the tag' }).getByRole('button', { name: 'Delete tag' }).click()
  await expect(settings.getByRole('textbox', { name: 'Tag name' })).toHaveCount(1)
  await closeSettings()
  await expect(row('Crash on start').locator('.tag')).toHaveText(['Ready for prod'])
})
