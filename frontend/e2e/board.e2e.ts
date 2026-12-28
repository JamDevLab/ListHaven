import { expect, test, type Page } from '@playwright/test'
import { drag, newList } from './helpers.js'

async function newBoard(page: Page, ...titles: string[]) {
  await page.goto('/')
  await expect(page.locator('.add')).toBeVisible()
  if (await page.getByRole('button', { name: 'Show lists' }).isVisible()) await page.getByRole('button', { name: 'Show lists' }).click()
  await newList(page, 'Board')
  await expect(page.locator('.board section')).toHaveCount(3)
  await expect(page.locator('aside.open')).toHaveCount(0)
  await page.locator('.add').click()
  for (const title of titles) {
    await page.getByRole('dialog').getByRole('textbox').first().fill(title)
    await page.keyboard.press('Enter')
    await expect(page.locator('.slot', { hasText: title })).toBeVisible()
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
}
const column = (page: Page, name: string) => page.getByRole('region', { name, exact: true })
const names = (page: Page, col: string) => column(page, col).locator('.slot > .task > .row .ttl').allTextContents()
const settled = (page: Page) => page.waitForFunction(() => document.getAnimations().length === 0)

async function dragTo(page: Page, title: string, to: { x: number; y: number }) {
  await settled(page)
  const b = (await page.locator('.slot', { hasText: title }).boundingBox())!
  await page.mouse.move(b.x + b.width / 2, b.y + 14)
  await page.mouse.down()
  await page.mouse.move(to.x, to.y, { steps: 8 })
  await page.mouse.up()
}
const bottomOf = async (page: Page, col: string) => {
  const b = (await column(page, col).boundingBox())!
  return { x: b.x + b.width / 2, y: b.y + b.height - 8 }
}

test('board: dragging between the columns, next to a task, to done and back', async ({ page }) => {
  await newBoard(page, 'C', 'B', 'A')
  const boxes = await Promise.all(['To do', 'In progress', 'Done'].map(async (n) => (await column(page, n).boundingBox())!))
  expect(new Set(boxes.map((b) => b.y)).size).toBe(1) // side by side
  await expect.poll(() => names(page, 'To do')).toEqual(['A', 'B', 'C'])

  await dragTo(page, 'B', await bottomOf(page, 'In progress'))
  await expect.poll(() => names(page, 'In progress')).toEqual(['B'])
  await settled(page)
  const b = (await page.locator('.slot', { hasText: 'B' }).boundingBox())!
  await dragTo(page, 'C', { x: b.x + 60, y: b.y + 4 })
  await expect.poll(() => names(page, 'In progress')).toEqual(['C', 'B'])

  await dragTo(page, 'C', await bottomOf(page, 'Done'))
  await expect.poll(() => names(page, 'Done')).toEqual(['C'])
  await page.screenshot({ path: '../.tools/board-pc.png' })
  await page.keyboard.press('Control+z')
  await expect.poll(() => names(page, 'In progress')).toEqual(['C', 'B'])

  // Ticking moves it to Done too; from there it can be dragged back into another column.
  await page.getByRole('checkbox', { name: /"?B"?/ }).last().click()
  await expect.poll(() => names(page, 'Done')).toEqual(['B'])
  await dragTo(page, 'B', await bottomOf(page, 'To do'))
  await expect.poll(() => names(page, 'To do')).toEqual(['A', 'B'])

  // Let go where it was picked up: nothing changes.
  const a = (await page.locator('.slot', { hasText: 'A' }).boundingBox())!
  await dragTo(page, 'A', { x: a.x + a.width / 2 + 12, y: a.y + 16 })
  await page.waitForTimeout(200)
  expect(await names(page, 'To do')).toEqual(['A', 'B'])
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // Sorted by title the column can still be changed.
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitemradio', { name: 'Title' }).click()
  await page.keyboard.press('Escape')
  await dragTo(page, 'A', await bottomOf(page, 'In progress'))
  await expect.poll(() => names(page, 'In progress')).toEqual(['A', 'C'])
  await page.reload()
  await expect.poll(() => names(page, 'In progress')).toEqual(['A', 'C'])
})

test('board: Alt and the arrow keys move a task; the list can be duplicated', async ({ page }) => {
  await newBoard(page, 'B', 'A')
  // The focus follows the task from column to column.
  await page.locator('[data-task-id]', { hasText: 'A' }).focus()
  const press = async (key: string) => {
    await expect(page.locator('[data-task-id]:focus')).toHaveText(/^A/)
    await page.waitForTimeout(200)
    await page.keyboard.press(key)
  }
  await press('Alt+ArrowRight')
  await expect.poll(() => names(page, 'In progress')).toEqual(['A'])
  await press('Alt+ArrowRight')
  await expect.poll(() => names(page, 'Done')).toEqual(['A'])
  await press('Alt+ArrowLeft')
  await expect.poll(() => names(page, 'In progress')).toEqual(['A'])
  await press('Alt+ArrowLeft')
  await expect.poll(() => names(page, 'To do')).toEqual(['B', 'A'])
  await press('Alt+ArrowUp')
  await expect.poll(() => names(page, 'To do')).toEqual(['A', 'B'])
  await press('Alt+ArrowRight')
  await expect.poll(() => names(page, 'In progress')).toEqual(['A'])

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Duplicate list' }).click()
  await expect(page.locator('main h2')).toHaveText('Board (copy)')
  await expect.poll(() => names(page, 'In progress')).toEqual(['A'])
})

test('board: a task dropped on an open subtask lands beside its task', async ({ page }) => {
  await newBoard(page, 'Other', 'Parent')
  await page.locator('[data-task-id]', { hasText: 'Parent' }).click()
  await page.getByRole('dialog').getByRole('textbox', { name: /subtask/i }).fill('Child')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Expand all' }).click()
  await page.keyboard.press('Escape')
  await settled(page)
  const child = (await page.locator('.sr', { hasText: 'Child' }).boundingBox())!
  await dragTo(page, 'Other', { x: child.x + 60, y: child.y + child.height / 2 })
  await page.waitForTimeout(300)
  await expect(page.locator('.slot')).toHaveCount(2)
  expect((await names(page, 'To do')).sort()).toEqual(['Other', 'Parent'])
})

test.describe('on a phone', () => {
  test.use({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })
  test('board: the columns are below each other; hold and drag, or choose the column in the details', async ({ page }) => {
    await newBoard(page, 'B', 'A')
    await page.getByRole('button', { name: 'List menu' }).click()
    await page.getByRole('menuitem', { name: 'Columns below each other' }).click()
    await page.keyboard.press('Escape')
    const [open, doing] = [(await column(page, 'To do').boundingBox())!, (await column(page, 'In progress').boundingBox())!]
    expect(doing.y).toBeGreaterThan(open.y + open.height)
    await settled(page)
    const from = (await page.locator('.slot', { hasText: 'A' }).boundingBox())!
    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y?: number) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: y === undefined ? [] : [{ x: 160, y }] })
    const start = from.y + from.height / 2
    const end = doing.y + doing.height - 12
    await touch('touchStart', start)
    await page.waitForTimeout(500)
    for (let i = 1; i <= 6; i++) await touch('touchMove', start + ((end - start) * i) / 6)
    await touch('touchEnd')
    await expect.poll(() => names(page, 'In progress')).toEqual(['A'])
    await page.waitForTimeout(500)
    await page.screenshot({ path: '../.tools/board-phone.png' })

    await page.locator('[data-task-id]', { hasText: 'B' }).tap()
    await page.getByRole('dialog').getByRole('button', { name: 'In progress' }).click()
    await expect.poll(() => names(page, 'In progress')).toEqual(['B', 'A']) // A was dropped at the end
  })

  test('board: swipe over the dots to change the column, on a task to indent; hold a task at the edge to take it along', async ({ page }) => {
    await newBoard(page, 'B', 'A')
    await settled(page)
    const box = async (name: string) => (await column(page, name).boundingBox())!
    const dots = page.getByRole('navigation', { name: 'Columns' })
    const { x, width } = await box('To do')
    expect(width).toBeGreaterThan(350)
    expect((await box('In progress')).x).toBeLessThan(385) // the next one shows its edge
    const row = async (title: string) => {
      const b = (await page.locator('[data-task-id]', { hasText: title }).boundingBox())!
      return { x: b.x + b.width / 2, y: b.y + b.height / 2 }
    }

    // On a task: it becomes a subtask and a task again, the columns stay where they are.
    let at = await row('B')
    await drag(page, [150, at.y], [280, at.y])
    await expect.poll(() => names(page, 'To do')).toEqual(['A'])
    await settled(page)
    at = await row('B')
    await drag(page, [280, at.y], [120, at.y])
    await expect.poll(() => names(page, 'To do')).toEqual(['A', 'B'])
    expect((await box('To do')).x).toBe(x)
    await page.screenshot({ path: '../.tools/board-phone-wide.png' })

    const bar = (await dots.boundingBox())!
    const y = bar.y + bar.height / 2
    await drag(page, [250, y], [120, y])
    await expect(dots.getByRole('button', { name: 'In progress' })).toHaveAttribute('aria-current', 'true')
    await expect.poll(async () => (await box('In progress')).x).toBeLessThan(20)
    await settled(page)
    await page.waitForTimeout(300)
    await page.screenshot({ path: '../.tools/board-phone-middle.png' })
    await drag(page, [120, y], [250, y])
    await expect.poll(async () => (await box('To do')).x).toBe(x)
    await page.waitForTimeout(300) // a tap while the columns still slide only stops them, says the browser
    await dots.getByRole('button', { name: 'Done' }).tap()
    await expect.poll(async () => (await box('Done')).x).toBeLessThan(30)
    const jump = page.getByRole('combobox', { name: 'Go to column' })
    await expect(jump).toHaveValue('done')
    await jump.selectOption({ label: 'In progress (0)' })
    await expect.poll(async () => (await box('In progress')).x).toBeLessThan(20)
    await expect(jump).toHaveValue('doing')
    await page.waitForTimeout(300)
    await page.screenshot({ path: '../.tools/board-jump.png' })
    await dots.getByRole('button', { name: 'To do' }).tap()
    await expect.poll(async () => (await box('To do')).x).toBe(x)

    const cdp = await page.context().newCDPSession(page)
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
      cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
    // Two columns further, to Done, while the finger stays at the right edge.
    await page.waitForTimeout(300)
    const from = await row('A')
    await touch('touchStart', from.x, from.y)
    await page.waitForTimeout(500)
    for (let i = 1; i <= 6; i++) await touch('touchMove', from.x + ((375 - from.x) * i) / 6, from.y + 60)
    await expect.poll(async () => (await column(page, 'Done').boundingBox())!.x, { timeout: 8000 }).toBeLessThan(120)
    await touch('touchMove', 300, from.y + 60)
    await page.waitForTimeout(300)
    await page.screenshot({ path: '../.tools/board-swipe.png' })
    await touch('touchEnd')
    await expect.poll(() => names(page, 'Done')).toEqual(['A'])
  })
})

test('board: rename, add, sort and delete columns', async ({ page }) => {
  await newBoard(page, 'B', 'A')
  const titles = () => page.locator('.board section').evaluateAll((all) => all.map((x) => x.getAttribute('aria-label')))
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await page.getByRole('button', { name: /^Columns/ }).click()
  const dialog = page.getByRole('dialog', { name: 'Columns' })
  const field = dialog.getByRole('textbox', { name: 'Column name' })
  for (const [i, name] of [[0, 'Ideas'], [2, 'Shipped']] as const) {
    await field.nth(i).fill(name)
    await field.nth(i).press('Tab')
  }
  await expect.poll(titles).toEqual(['Ideas', 'In progress', 'Shipped'])
  await dialog.getByRole('textbox', { name: 'New column' }).fill('Review')
  await page.keyboard.press('Enter')
  await expect.poll(titles).toEqual(['Ideas', 'In progress', 'Review', 'Shipped'])
  await dialog.getByRole('button', { name: 'Move Ideas down' }).click()
  await expect.poll(titles).toEqual(['In progress', 'Ideas', 'Review', 'Shipped'])
  await page.screenshot({ path: '../.tools/board-columns.png' })
  await dialog.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('dialog', { name: 'List settings' }).getByRole('button', { name: 'Close' }).click()
  await expect.poll(() => names(page, 'Ideas')).toEqual(['A', 'B']) // they stay in their column
  await dragTo(page, 'A', await bottomOf(page, 'Review'))
  await expect.poll(() => names(page, 'Review')).toEqual(['A'])
  await settled(page)
  await page.locator('[data-task-id]', { hasText: 'A' }).click()
  await expect(page.getByRole('dialog').getByRole('button', { name: 'Review' })).toHaveAttribute('aria-pressed', 'true')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await page.getByRole('button', { name: /^Columns/ }).click()
  await dialog.getByRole('button', { name: 'Delete column Review' }).click()
  await page.getByRole('button', { name: 'Delete column', exact: true }).click()
  await expect.poll(titles).toEqual(['In progress', 'Ideas', 'Shipped'])
  await expect.poll(() => names(page, 'In progress')).toEqual(['A'])
})

test('board: the bin in the head of the last column deletes the done tasks, with undo', async ({ page }) => {
  await newBoard(page, 'B', 'A')
  const bin = column(page, 'Done').getByRole('button', { name: 'Delete done' })
  await expect(bin).toHaveCount(0)
  await page.getByRole('checkbox', { name: 'Mark "A" as done' }).click()
  await expect.poll(() => names(page, 'Done')).toEqual(['A'])
  await bin.click()
  await expect.poll(() => names(page, 'Done')).toEqual([])
  await expect.poll(() => names(page, 'To do')).toEqual(['B'])
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => names(page, 'Done')).toEqual(['A'])
})
