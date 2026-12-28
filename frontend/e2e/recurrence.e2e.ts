import { expect, test } from '@playwright/test'

test('ticking a repeating task moves its due date and keeps it open', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })
  await input.fill('Water plants')
  await input.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: /^Water plants/ }).click()
  const details = page.getByRole('dialog')
  await details.getByRole('button', { name: 'Add date/time' }).click()
  const sheet = page.getByRole('dialog', { name: 'Choose a date' })
  await sheet.getByRole('button', { name: 'Repeat' }).click() // no due date yet: it becomes today
  const repeat = page.getByRole('dialog', { name: 'Repeat' })
  await repeat.getByLabel('Unit').selectOption('DAILY')
  await repeat.getByRole('button', { name: 'Done' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(details.getByRole('button', { name: 'Due date: Today · Daily' })).toBeVisible()

  await details.getByRole('button', { name: 'Mark as done' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: /^Water plants/ }).click()
  await expect(details.getByRole('button', { name: 'Due date: Tomorrow · Daily' })).toBeVisible()
  await expect(details.getByRole('button', { name: /^Remind me/ })).toHaveCount(0) // it moved along
  await expect(details.getByRole('button', { name: 'Mark as done' })).toBeVisible()
  await expect(details).toContainText('Last done')
})

test('repeat: weekdays, the start on one of them, and the end', async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 23, 14, 30)) // a Wednesday
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const add = page.getByRole('dialog', { name: /^Add task/ })
  await add.getByRole('textbox', { name: 'Add task' }).fill('Bins')
  await add.getByRole('button', { name: 'More options' }).click()
  await add.getByRole('button', { name: 'Add date/time' }).click()
  const sheet = page.getByRole('dialog', { name: 'Choose a date' })
  await sheet.getByRole('button', { name: 'Repeat' }).click()
  const repeat = page.getByRole('dialog', { name: 'Repeat' })
  await expect(repeat.getByRole('button', { name: 'Wednesday' })).toHaveAttribute('aria-pressed', 'true')
  await repeat.getByLabel('Every').fill('2')
  await repeat.getByLabel('Every').press('Enter') // does not send the add form
  await repeat.getByRole('button', { name: 'Friday' }).click()
  await repeat.getByRole('button', { name: 'Monday' }).click()
  await repeat.getByRole('button', { name: 'Wednesday' }).click()
  await repeat.getByLabel('times').fill('2')
  await expect(repeat.getByRole('radio', { name: 'After' })).toBeChecked()
  await repeat.getByRole('button', { name: 'Done' }).click()
  await expect(sheet.getByRole('button', { name: 'Friday, December 25' })).toHaveAttribute('aria-pressed', 'true')
  await sheet.getByRole('button', { name: 'Done', exact: true }).click()
  await expect(add.getByRole('button', { name: 'Due date: Fri · Every 2 weeks · 2 more times, then done' })).toBeVisible()
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await add.getByRole('button', { name: 'Close' }).click()

  await page.getByRole('checkbox', { name: 'Mark "Bins" as done' }).click()
  const row = page.getByRole('button', { name: /^Bins/ })
  await expect(row).toContainText('Jan 4') // Monday, two weeks on
  await expect(page.locator('.ticking')).toHaveCount(0) // a double tap counts once
  await page.getByRole('checkbox', { name: 'Mark "Bins" as done' }).click()
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()
})
