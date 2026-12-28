import { expect, test } from '@playwright/test'
import { newShoppingList } from './helpers.js'

test('tiles: an item is ticked by its tile and opened by the button in the corner', async ({ page }) => {
  await page.goto('/')
  await newShoppingList(page)
  await page.getByRole('button', { name: 'Add item' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add item' })
  for (const name of ['2 kg Kartoffeln', 'Tomaten', 'Brokkoli', 'Erdbeeren', '6 Joghurt', 'Butter', 'Skyr', 'Hafermilch', 'Gemüsebrühe', '500 g Mehl', 'Olivenöl', 'Schokolade', 'Kartoffelchips', 'Mineralwasser mit Kohlensäure medium', 'Zahnpasta', 'Handcreme', 'Geschenk', 'Brot', 'Lachs']) {
    await input.fill(name)
    await input.press('Enter')
    await expect(input).toHaveValue('')
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Show as tiles' }).click()
  await page.getByRole('checkbox', { name: 'Mark "Butter" as done' }).click()
  await page.locator('.fold').click()
  await expect(page.getByRole('checkbox', { name: 'Mark "Butter" as not done' })).toBeChecked()
  if (process.env.SHOTS) {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      for (const [w, h] of [[390, 1500], [1280, 1100]]) {
        await page.setViewportSize({ width: w, height: h })
        await page.waitForTimeout(500)
        await page.screenshot({ path: `../.tools/tiles-${scheme}-${w}.png` })
      }
    }
  }
  await page.locator('.tile', { hasText: 'Skyr' }).hover()
  await page.locator('.tile', { hasText: 'Skyr' }).getByRole('button', { name: 'Open details' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toHaveValue('Skyr')
})

test('a tile is dragged to a list in the side bar, and is not ticked by that', async ({ page }) => {
  await page.goto('/')
  await newShoppingList(page)
  await page.getByRole('button', { name: 'Add item' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add item' })
  await input.fill('Butter')
  await input.press('Enter')
  await expect(input).toHaveValue('')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Show as tiles' }).click()
  await page.waitForFunction(() => document.getAnimations().length === 0)

  const target = page.getByRole('complementary').getByRole('button', { name: /^Tasks/ })
  const from = (await page.locator('.tile').boundingBox())!
  const to = (await target.boundingBox())!
  await page.mouse.move(from.x + 40, from.y + 60)
  await page.mouse.down()
  await page.mouse.move(to.x + 40, to.y + to.height / 2, { steps: 8 })
  await expect(page.locator('.drag-label')).toHaveText('Butter')
  await page.mouse.up()
  await expect(page.locator('.tile')).toHaveCount(0)
  await target.click()
  await expect(page.getByRole('checkbox', { name: 'Mark "Butter" as done' })).not.toBeChecked()
})
