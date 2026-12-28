import { expect, type Page } from '@playwright/test'

/** Creates a list of the given type (its name as shown) in the "New list" dialog; without a name it is called like the type. */
export async function newList(page: Page, type: string, name = '') {
  await page.getByRole('button', { name: 'New list' }).click()
  const dialog = page.getByRole('dialog', { name: 'New list' })
  await dialog.getByRole('radio', { name: type }).check()
  await dialog.getByRole('textbox', { name: 'Name' }).fill(name)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(dialog).toHaveCount(0)
}

export async function newShoppingList(page: Page) {
  await newList(page, 'Shopping list')
  await expect(page.getByRole('heading', { name: 'Shopping list' })).toBeVisible()
}

/** One finger drawn over the page in small steps and lifted after `hold` ms. */
export async function drag(page: Page, from: [number, number], to: [number, number], hold = 0) {
  const cdp = await page.context().newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  await touch('touchStart', ...from)
  for (let i = 1; i <= 8; i++) await touch('touchMove', from[0] + ((to[0] - from[0]) * i) / 8, from[1] + ((to[1] - from[1]) * i) / 8)
  await page.waitForTimeout(hold)
  await touch('touchEnd')
}

/** A photo as a camera writes it: large, with a note about the place in its header. */
export async function cameraPhoto(page: Page) {
  const base64 = await page.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 3000, height: 2000 })
    const ctx = canvas.getContext('2d')!
    ctx.fillStyle = '#c33'
    ctx.fillRect(0, 0, 3000, 2000)
    return canvas.toDataURL('image/jpeg').split(',')[1]
  })
  const jpeg = Buffer.from(base64, 'base64')
  const note = Buffer.from('Exif\0\0GPS-SECRET')
  const app1 = Buffer.from([0xff, 0xe1, 0, note.length + 2])
  return { name: 'home.jpg', mimeType: 'image/jpeg', buffer: Buffer.concat([jpeg.subarray(0, 2), app1, note, jpeg.subarray(2)]) }
}
