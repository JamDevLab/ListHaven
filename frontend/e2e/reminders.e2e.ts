import { expect, test, type Page } from '@playwright/test'

// A Wednesday afternoon, so that "today" still has times to offer.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date(2026, 11, 23, 14, 30))
  await page.goto('/')
})

const row = (page: Page, title: string) => page.getByRole('button', { name: new RegExp(`^${title}`) })

async function add(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Add task' }).fill(title)
  await dialog.getByRole('textbox', { name: 'Add task' }).press('Enter')
  return dialog
}

test('a date in the title is recognized, and can be turned down', async ({ page }) => {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox', { name: 'Add task' })
  await input.fill('Dentist tomorrow at 4pm')
  await expect(dialog.getByRole('status').filter({ hasText: 'Tomorrow, 16:00' })).toBeVisible()
  await input.press('Enter')
  await expect(row(page, 'Dentist')).toContainText('Tomorrow, 16:00')

  await input.fill('Watch Friday')
  await dialog.getByRole('button', { name: 'Do not use as a date' }).click()
  await input.press('Enter')
  await expect(row(page, 'Watch Friday')).toBeVisible()
})

test('the month sheet and the clock, by pointer and by keyboard', async ({ page }) => {
  await (await add(page, 'Call')).getByRole('button', { name: 'Close' }).click()
  await row(page, 'Call').click()
  const details = page.getByRole('dialog', { name: 'Tasks' })
  await details.getByRole('button', { name: 'Add date/time' }).click()
  const sheet = page.getByRole('dialog', { name: 'Choose a date' })
  await expect(sheet.getByRole('button', { name: 'Wednesday, December 23' })).toBeFocused()
  await sheet.getByRole('button', { name: 'Set time' }).click()
  const clock = page.getByRole('dialog', { name: 'Choose a time' })
  await expect(clock.getByRole('button', { name: 'OK' })).toBeFocused() // a number field would show its text as selected
  const box = (await clock.locator('.dial').boundingBox())!
  const [cx, cy, r] = [box.x + box.width / 2, box.y + box.height / 2, box.width / 2]
  await page.mouse.click(cx + r * 0.56, cy) // inner ring, right: 15
  await expect(clock.getByLabel('Hour')).toHaveValue('15')
  await page.mouse.click(cx, cy + r * 0.84) // bottom: 30
  await expect(clock.getByLabel('Minute')).toHaveValue('30')
  await clock.getByRole('button', { name: 'OK' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(details.getByRole('button', { name: 'Due date: Today, 15:30' })).toBeVisible()

  await details.getByRole('button', { name: /^Due date: / }).click()
  await page.keyboard.press('ArrowDown') // a week on: Dec 30
  await expect(sheet.getByRole('button', { name: 'Wednesday, December 30' })).toBeFocused()
  await page.keyboard.press('PageDown')
  await expect(sheet.getByRole('heading', { name: 'January 2027' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Time: 15:30' }).click()
  await clock.getByLabel('Hour').press('ArrowUp')
  await page.keyboard.press('Tab')
  await page.keyboard.type('05')
  await page.keyboard.press('Enter')
  await expect(sheet.getByRole('button', { name: 'Time: 16:05' })).toBeVisible()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(details.getByRole('button', { name: 'Due date: Jan 30, 2027, 16:05' })).toBeVisible()

  await details.getByRole('button', { name: /^Due date: / }).click()
  await sheet.getByRole('button', { name: 'Previous month' }).click()
  await sheet.getByRole('button', { name: 'Cancel' }).click()
  await expect(details.getByRole('button', { name: 'Due date: Jan 30, 2027, 16:05' })).toBeVisible()
  await expect(details.getByRole('button', { name: 'Add reminder' })).toHaveCount(0) // the due date is the reminder
})

test('a time or day that is over cannot be chosen', async ({ page }) => {
  await (await add(page, 'Call today at 16:00')).getByRole('button', { name: 'Close' }).click()
  await row(page, 'Call').click()
  const details = page.getByRole('dialog', { name: 'Tasks' })
  await details.getByRole('button', { name: /^Due date: / }).click()
  const sheet = page.getByRole('dialog', { name: 'Choose a date' })
  await expect(sheet.getByRole('button', { name: 'Tuesday, December 22' })).toBeDisabled()
  await expect(sheet.getByRole('button', { name: 'Previous month' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Time: 16:00' }).click()
  const clock = page.getByRole('dialog', { name: 'Choose a time' })
  const box = (await clock.locator('.dial').boundingBox())!
  const [cx, cy, r] = [box.x + box.width / 2, box.y + box.height / 2, box.width / 2]
  await page.mouse.click(cx + r * 0.84, cy) // outer ring, right: 3 in the morning
  await expect(clock.getByLabel('Hour')).toHaveValue('16')
  await clock.getByLabel('Hour').fill('09')
  await expect(clock.getByRole('status')).toHaveText('This time is already over.')
  await expect(clock.getByRole('button', { name: 'OK' })).toBeDisabled()
  await clock.getByRole('button', { name: 'Cancel' }).click()

  // A time that fits tomorrow does not fit today.
  await sheet.getByRole('button', { name: 'Thursday, December 24' }).click()
  await sheet.getByRole('button', { name: 'Time: 16:00' }).click()
  await clock.getByLabel('Hour').fill('09')
  await clock.getByRole('button', { name: 'OK' }).click()
  await sheet.getByRole('button', { name: 'Wednesday, December 23' }).click()
  await expect(sheet.getByRole('button', { name: 'Done' })).toBeDisabled()
  await sheet.getByRole('button', { name: 'Clear time' }).click()
  await sheet.getByRole('button', { name: 'Done' }).click()
  await expect(details.getByRole('button', { name: 'Due date: Today', exact: true })).toBeVisible()
})

test('"Move" in a notification opens the task with the choice of a new time', async ({ page }) => {
  await (await add(page, 'Call tomorrow at 9:15')).getByRole('button', { name: 'Close' }).click()
  await row(page, 'Call').click()
  const move = page.getByRole('dialog', { name: 'Move to another time' })
  const open = async () => {
    await page.evaluate(() => (location.hash = `${location.hash.replace(/\/postpone$/, '')}/postpone`))
    await expect(move).toBeVisible()
  }
  await open()
  expect(new URL(page.url()).hash).not.toContain('postpone')
  await expect(move.getByRole('button', { name: /^Today/ })).toHaveText('Today16:00') // 14:30 now: the next one in one to three hours
  await move.getByRole('button', { name: /^Today/ }).click()
  await expect(page.getByRole('dialog', { name: 'Tasks' }).getByRole('button', { name: 'Due date: Today, 16:00' })).toBeVisible()
  await open()
  await expect(move.getByRole('button', { name: /^Next week / })).toHaveText('Next weekMon, 16:00')
  await move.getByRole('button', { name: /^Next weekend/ }).click()
  await expect(page.getByRole('dialog', { name: 'Tasks' }).getByRole('button', { name: 'Due date: Sat, 16:00' })).toBeVisible()
  await open()
  await move.getByRole('button', { name: 'Another day or time' }).click()
  await move.last().getByRole('button', { name: 'Wednesday, December 30' }).click()
  await move.last().getByRole('button', { name: 'Done' }).click()
  await expect(move).toHaveCount(0)
  await page.getByRole('dialog', { name: 'Tasks' }).getByRole('button', { name: 'Close' }).first().click()
  await expect(row(page, 'Call')).toContainText('Dec 30')
})
