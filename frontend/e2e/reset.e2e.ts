import { expect, test, type Page } from '@playwright/test'
import { newList } from './helpers.js'

/** New list switched to the given type (the list menu → settings → "List type"), then the add dialog opened. */
async function switchedList(page: Page, type: string) {
  await newList(page, 'Task list')
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const settings = page.getByRole('dialog', { name: 'List settings' })
  await settings.getByRole('combobox', { name: 'List type' }).selectOption(type)
  await settings.getByRole('button', { name: 'Close' }).click()
}

/** The tick box of the row with this title. */
const box = (page: Page, title: string) => page.getByRole('checkbox', { name: new RegExp(`"${title}"`) })

async function addAll(page: Page, button: string, names: string[]) {
  await page.getByRole('button', { name: button }).first().click()
  const dialog = page.getByRole('dialog')
  const input = dialog.getByRole('textbox', { name: button })
  for (const name of names) {
    await input.fill(name)
    await input.press('Enter')
    await expect(page.locator('[data-task-id]', { hasText: name })).toBeVisible()
  }
  await dialog.getByRole('button', { name: 'Close' }).click()
}

test('packing list: tick two, Uncheck all opens them again', async ({ page }) => {
  await page.goto('/')
  await switchedList(page, 'packing')
  await addAll(page, 'Add item', ['Socks', 'Passport', 'Charger'])
  await box(page, 'Socks').click()
  await box(page, 'Passport').click()
  await expect(page.getByText('1 open')).toBeVisible()

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Uncheck all' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Uncheck all' }).click()
  await expect(page.getByText('3 open')).toBeVisible()
  await expect(box(page, 'Socks')).toHaveAttribute('aria-checked', 'false')

  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByText('1 open')).toBeVisible()
})

test('checklist: chosen under New list, ticks stay in place, Uncheck all starts over', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Checklist')
  await addAll(page, 'Add item', ['Windows', 'Heating'])
  await box(page, 'Heating').click()
  await expect(page.getByText('1 open')).toBeVisible()
  await expect(page.getByRole('button', { name: /^Done \(/ })).toHaveCount(0)

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Uncheck all' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Uncheck all' }).click()
  await expect(page.getByText('2 open')).toBeVisible()
})

test('routine: a step ticked yesterday is open again today, and stays in place while ticked', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 10, 24, 20, 0) })
  await page.goto('/')
  await switchedList(page, 'routine')
  await addAll(page, 'Add step', ['Brush teeth', 'Vitamins'])
  await box(page, 'Brush teeth').click()
  // Done steps are not moved to a done section.
  await expect(page.locator('[data-task-id]').first()).toContainText('Vitamins')
  await expect(box(page, 'Brush teeth')).toHaveAttribute('aria-checked', 'true')

  await page.clock.setSystemTime(new Date(2026, 10, 25, 7, 0))
  await page.reload()
  await expect(box(page, 'Brush teeth')).toHaveAttribute('aria-checked', 'false')
  await expect(page.getByText('2 open')).toBeVisible()
})

test('switching to a self-resetting type asks before it reopens done tasks', async ({ page }) => {
  await page.goto('/')
  await switchedList(page, 'packing')
  await addAll(page, 'Add item', ['Socks'])
  await box(page, 'Socks').click()
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const type = page.getByRole('combobox', { name: 'List type' })
  await type.selectOption('routine')
  await expect(page.getByText('Done tasks become open again (1).', { exact: false })).toBeVisible()
  await page.getByRole('button', { name: 'Cancel' }).click()
  await expect(type).toHaveValue('packing')
})
