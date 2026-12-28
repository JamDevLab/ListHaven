import { expect, test } from '@playwright/test'
import { cameraPhoto, newList } from './helpers.js'

test('a collection takes several photos at once and shows them as tiles that can be sorted', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Collection')
  const photo = await cameraPhoto(page)
  await page.locator('.addrow input[type=file]').setInputFiles([
    { ...photo, name: 'Barn.jpg' },
    { name: 'broken.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('no picture') },
    { ...photo, name: 'Kitchen.jpg' },
    { ...photo, name: 'IMG_1234.jpg' },
  ])
  const names = page.locator('.photos .nm')
  await expect(names).toHaveText(['Barn', 'Kitchen', 'Photo'])
  await expect(page.getByRole('main').getByRole('alert')).toContainText('cannot be opened as photos: 1')
  await expect(page.locator('.photos img').first()).toHaveAttribute('src', /^blob:/)

  await page.waitForFunction(() => document.getAnimations().length === 0)
  const from = (await page.locator('.photos .tile').nth(2).boundingBox())!
  const to = (await page.locator('.photos .tile').nth(0).boundingBox())!
  await page.mouse.move(from.x + 60, from.y + 60)
  await page.mouse.down()
  await page.mouse.move(to.x + 20, to.y + 100, { steps: 8 }) // the lower left: before it, as the left half counts
  await page.mouse.up()
  await expect(names).toHaveText(['Photo', 'Barn', 'Kitchen'])

  await page.getByRole('button', { name: 'Open the photo of "Barn"' }).click()
  await page.getByRole('dialog', { name: 'Barn' }).getByRole('button', { name: 'Close' }).click()
  await page.locator('.tile', { hasText: 'Kitchen' }).hover()
  await page.locator('.tile', { hasText: 'Kitchen' }).getByRole('button', { name: 'Open details' }).click()
  await expect(page.getByRole('dialog').getByRole('textbox', { name: 'Title' })).toHaveValue('Kitchen')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).first().click()

  await page.getByRole('button', { name: 'Show as list' }).click()
  await expect(page.getByRole('checkbox', { name: 'Mark "Barn" as done' })).toBeVisible()
  await page.reload()
  await expect(page.locator('.photos')).toHaveCount(0) // remembered
  await page.getByRole('button', { name: 'Show as tiles' }).click()
  await expect(names).toHaveCount(3)
})

test('adding photos can be undone', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Collection')
  const photo = await cameraPhoto(page)
  await page.locator('.addrow input[type=file]').setInputFiles([photo, photo])
  await expect(page.locator('.photos .tile')).toHaveCount(2)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(page.locator('.photos .tile')).toHaveCount(0)
})

test('the photo comes first when adding an entry, and needs no title', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Collection')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByRole('button', { name: 'Add entry' }).click()
  const dialog = page.getByRole('dialog', { name: 'Add entry' })
  await expect(dialog.getByRole('button', { name: 'More options' })).toHaveAttribute('aria-expanded', 'false')
  await dialog.locator('input[type=file]').first().setInputFiles(await cameraPhoto(page))
  await expect(dialog.getByRole('button', { name: 'Open photo' })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/add.png' })
  await dialog.getByRole('textbox', { name: 'Add entry' }).press('Enter')
  await dialog.getByRole('textbox', { name: 'Add entry' }).press('Enter') // adds nothing more
  await expect(page.locator('.photos .nm')).toHaveText(['Photo'])
  await expect(dialog.getByRole('button', { name: 'Open photo' })).toHaveCount(0)
  await page.keyboard.press('Escape')
  await page.locator('.tile').getByRole('button', { name: 'Open details' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Open photo' })).toBeVisible()
  if (process.env.SHOTS) await page.waitForTimeout(700).then(() => page.screenshot({ path: '../.tools/detail.png' }))
})
