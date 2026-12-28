import { expect, test } from '@playwright/test'
import { newList } from './helpers.ts'

test('the three dots of a task: top, date, subtask, indent, another list, delete', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Task list', 'Errands')
  await page.getByRole('link', { name: 'Tasks' }).or(page.getByRole('button', { name: /^Tasks/ })).first().click()
  const column = page.getByRole('region', { name: 'Tasks' })
  await column.getByRole('button', { name: 'Add task' }).click()
  for (const title of ['One', 'Two', 'Three']) {
    await page.locator('#add-title').fill(title)
    await page.keyboard.press('Enter')
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const titles = column.locator('.ttl')
  await expect(titles).toHaveCount(3)
  const menu = page.getByRole('menu', { name: 'Task menu' })
  const row = (title: string) => column.locator('.row', { hasText: title })
  const open = async (title: string) => {
    await row(title).hover()
    await row(title).getByRole('button', { name: 'Task menu' }).click()
    await expect(menu).toBeVisible()
  }
  const last = (await titles.last().textContent())!
  const first = (await titles.first().textContent())!

  await open(last)
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/row-menu.png' })
  await menu.getByRole('menuitem', { name: 'Move to top' }).click()
  await expect(menu).toHaveCount(0)
  await expect(titles.first()).toHaveText(last)

  // The keyboard: arrows go through it, Escape gives the focus back.
  await open(last)
  await expect(menu.getByRole('menuitem', { name: 'Indent' })).toHaveCount(0) // nothing above it
  await page.keyboard.press('ArrowDown')
  await expect(menu.getByRole('menuitem', { name: 'Move to top' })).toBeFocused()
  await page.keyboard.press('Escape')
  await expect(menu).toHaveCount(0)
  await expect(row(last).getByRole('button', { name: 'Task menu' })).toBeFocused()

  await open(first)
  await page.mouse.click(5, 5)
  await expect(menu).toHaveCount(0)

  await open(first)
  await menu.getByRole('menuitem', { name: 'Add date' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Done' }).click()
  await expect(row(first).locator('.today')).toBeVisible()

  await open('Two')
  await menu.getByRole('menuitem', { name: 'Add subtask' }).click()
  await expect(page.getByRole('textbox', { name: 'Add subtask' })).toBeFocused()
  await page.keyboard.type('Part')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await column.getByRole('button', { name: 'Show subtasks' }).click()
  await open('Part')
  await menu.getByRole('menuitem', { name: 'Outdent' }).click()
  await expect(titles).toHaveCount(4)
  await open('Part')
  await menu.getByRole('menuitem', { name: 'Indent' }).click()
  await expect(column.locator('.subs .ttl')).toHaveText('Part')

  await open(first)
  await expect(menu.getByRole('menuitemradio', { name: 'Tasks' })).toBeChecked()
  await menu.getByRole('menuitemradio', { name: 'Errands' }).click()
  await expect(row(first)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(first)).toBeVisible()
  await open(first)
  await menu.getByRole('menuitem', { name: 'Delete' }).click()
  await expect(row(first)).toHaveCount(0)
  await open(last)
  await page.keyboard.press('Delete')
  await expect(menu).toHaveCount(0)
  await expect(row(last)).toHaveCount(0)
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(row(last)).toBeVisible()
})

test('with the mouse, a task pulled to the right becomes a subtask, pulled back to the left a task again', async ({ page }) => {
  await page.goto('/')
  const column = page.getByRole('region', { name: 'Tasks' })
  await column.getByRole('button', { name: 'Add task' }).click()
  for (const title of ['One', 'Two', 'Three']) {
    await page.locator('#add-title').fill(title)
    await page.keyboard.press('Enter')
    await expect(column.locator('.ttl', { hasText: title })).toBeVisible()
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  const titles = column.locator('.ttl')
  const [first, second] = await titles.allTextContents()
  const pull = async (title: string, dx: number, dy = 0) => {
    const row = column.locator('.row', { hasText: title })
    await expect(row).toHaveCount(1) // the one that glides away is gone
    const b = (await row.boundingBox())!
    await page.mouse.move(b.x + 150, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(b.x + 150 + dx, b.y + b.height / 2 + dy, { steps: 8 })
    if (process.env.SHOTS && title === second && dx > 0) await page.waitForTimeout(200).then(() => page.screenshot({ path: '../.tools/pull.png' }))
    await page.mouse.up()
  }
  const subs = column.locator('.subs .ttl')

  await pull(first, 60) // nothing above it
  await pull(second, 15) // too short
  await expect(subs).toHaveCount(0)
  await expect(page.getByRole('dialog')).toHaveCount(0) // a pull is not a click
  await pull(second, 60)
  await expect(subs).toHaveText([second])
  await pull(second, -60)
  await expect(subs).toHaveCount(0)
  await expect(titles.nth(1)).toHaveText(second)
  await pull(second, 60, 45) // over the next row it is sorting
  await expect(titles.last()).toHaveText(second)
  await expect(subs).toHaveCount(0)
})

test('a subtask shows its star and its link', async ({ page }) => {
  await page.goto('/')
  const column = page.getByRole('region', { name: 'Tasks' })
  await column.getByRole('button', { name: 'Add task' }).click()
  for (const title of ['Films', 'Iron Man']) {
    await page.locator('#add-title').fill(title)
    await page.keyboard.press('Enter')
    await expect(column.locator('.ttl', { hasText: title })).toBeVisible()
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  const lower = (await column.locator('.ttl').last().textContent())!
  await column.locator('[data-task-id]', { hasText: lower }).focus()
  await page.keyboard.press('Tab')
  const sub = column.locator('.subs .row', { hasText: lower })
  await sub.locator('[data-task-id]').click()
  await page.getByRole('textbox', { name: 'Link' }).fill('https://example.org/film')
  await page.keyboard.press('Tab')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)

  await expect(sub.getByRole('link')).toHaveAttribute('href', 'https://example.org/film')
  await sub.hover()
  await sub.getByRole('button', { name: 'Star' }).click()
  await expect(sub.getByRole('button', { name: 'Remove star' })).toHaveAttribute('aria-pressed', 'true')
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/subtask.png' })

  // Chrome can leave the inside of a CSS container dead to clicks after `inert` was lifted, so no row may be in one.
  const inContainer = await column.locator('[data-task-id]').evaluateAll((rows) =>
    rows.some((row) => {
      for (let el = row.parentElement; el; el = el.parentElement) if (getComputedStyle(el).containerType !== 'normal') return true
      return false
    }),
  )
  expect(inContainer).toBe(false)
})
