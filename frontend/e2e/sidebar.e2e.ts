import { mdiRocketLaunchOutline } from '@mdi/js'
import { expect, test } from '@playwright/test'

test('sidebar: the right mouse button opens the list settings; an icon can be chosen and reset', async ({ page }) => {
  await page.goto('/')
  const list = page.locator('[data-list-id]').first()
  const icon = () => list.locator('svg path').first().getAttribute('d')
  const before = await icon()
  await list.click({ button: 'right' })
  await page.getByRole('dialog').getByRole('button', { name: 'Choose icon' }).click()
  await page.screenshot({ path: '../.tools/list-icons.png' })
  await page.getByRole('button', { name: 'rocket' }).click()
  await expect.poll(icon).toBe(mdiRocketLaunchOutline)
  await page.reload()
  await expect.poll(icon).toBe(mdiRocketLaunchOutline)
  await list.click({ button: 'right' })
  await page.getByRole('button', { name: 'Choose icon' }).click()
  await page.getByRole('button', { name: 'Reset to automatic' }).click()
  await expect.poll(icon).toBe(before)
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })
  test('sidebar: holding a list opens its settings, a tap still opens the list', async ({ page }) => {
    await page.goto('/')
    await page.getByRole('button', { name: 'Show lists' }).click()
    const list = page.locator('[data-list-id]').first()
    await page.waitForFunction(() => document.getAnimations().length === 0)
    const b = (await list.boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: b.x + 60, y: b.y + b.height / 2 }] })
    await page.waitForTimeout(800)
    await expect(page.getByRole('dialog')).toHaveCount(0) // only when the finger is lifted
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] })
    await expect(page.getByRole('dialog').getByRole('heading', { name: 'List settings' })).toBeVisible()
    await page.getByRole('dialog').getByRole('button', { name: 'Back' }).click()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await list.tap()
    await expect(page.locator('aside.open')).toHaveCount(0)
  })
})
