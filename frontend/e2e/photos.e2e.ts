import { expect, test } from '@playwright/test'
import { cameraPhoto } from './helpers.js'

test('a photo is made smaller, loses its hidden data and can be added, opened, replaced and removed', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const add = page.getByRole('dialog')
  await add.getByRole('textbox', { name: 'Add task' }).fill('Lamp')
  await add.getByRole('button', { name: 'More options' }).click()
  await add.locator('input[type=file]').setInputFiles(await cameraPhoto(page))
  await expect(add.getByRole('button', { name: 'Open photo' })).toBeVisible()
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await add.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'Open the photo of "Lamp"' }).click()
  const view = page.getByRole('dialog', { name: 'Lamp' })
  const img = view.getByRole('img', { name: 'Photo' })
  await expect(img).toHaveAttribute('src', /^blob:/)
  await expect.poll(() => img.evaluate((el: HTMLImageElement) => [el.naturalWidth, el.naturalHeight])).toEqual([1280, 853])
  expect(await page.evaluate(async () => (await (await new Promise<Blob>((done) => {
    const open = indexedDB.open('listhaven')
    open.onsuccess = () => {
      const all = open.result.transaction('photos').objectStore('photos').getAll()
      all.onsuccess = () => done(all.result[0].blob)
    }
  })).text()).includes('GPS-SECRET'))).toBe(false)
  await view.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: /^Lamp/ }).click()
  const detail = page.getByRole('dialog')
  // An SVG can hold scripts: refused, the photo stays.
  await detail.locator('input[type=file]').setInputFiles({ name: 'x.svg', mimeType: 'image/svg+xml', buffer: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>') })
  await expect(detail.getByRole('alert')).toHaveText('This file cannot be opened as a photo.')
  await detail.getByRole('button', { name: 'Remove' }).click()
  await expect(detail.getByRole('button', { name: 'Add photo' })).toBeVisible()
  await expect(page.locator('main .pic')).toHaveCount(0)
  await detail.getByRole('button', { name: 'Close' }).first().click()

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await page.getByRole('checkbox', { name: /^Photos/ }).uncheck()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: /^Lamp/ }).click()
  await expect(detail.getByRole('button', { name: 'Add date/time' })).toBeVisible()
  await expect(detail.getByRole('button', { name: 'Add photo' })).toHaveCount(0)
})
