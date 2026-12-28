import { expect, test } from '@playwright/test'

test.use({ storageState: { cookies: [], origins: [] } })

test('introduction: on the first start until it is closed, and again from the options', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('dialog', { name: 'Welcome to ListHaven' })).toBeVisible()
  await page.reload()
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('dialog', { name: 'Your tasks' })).toContainText('The ? key')
  await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)

  await page.goto('/#/settings/about')
  await page.getByRole('button', { name: 'Show the introduction' }).click()
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await page.getByRole('button', { name: 'Set up an account' }).click()
  await expect(page.getByRole('heading', { name: 'Account & sync', level: 1 })).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
  // Back from there it goes on, so the other button is still in reach; also after a reload in between.
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Account & sync', level: 1 })).toBeVisible()
  await page.goBack()
  await page.getByRole('button', { name: 'Set up reminders' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'Back' }).click()
  await page.getByRole('button', { name: 'Start' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
})

test('introduction: a phone also learns the swipes', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 780 }, hasTouch: true, isMobile: true, storageState: { cookies: [], origins: [] } })
  const page = await context.newPage()
  await page.goto('/')
  for (let i = 0; i < 3; i++) await page.getByRole('button', { name: 'Next' }).click()
  await expect(page.getByRole('dialog', { name: 'Swiping and pulling' })).toContainText('dots at the bottom')
  await context.close()
})

test('introduction: an invite link is not covered by it', async ({ page }) => {
  await page.goto('/#/invite/abc')
  await expect(page.getByRole('heading', { name: 'Join with invite' })).toBeVisible()
  await expect(page.locator('dialog')).toHaveCount(0)
})
