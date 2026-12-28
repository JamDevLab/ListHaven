import { expect, test, type Page } from '@playwright/test'
import { newShoppingList, newList } from './helpers.ts'

/** Fills the first list with "Task 1" … "Task n" straight in IndexedDB and reloads. */
async function fill(page: Page, count: number) {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  const listId = decodeURIComponent(new URL(page.url()).hash.split('/')[2])
  await page.evaluate(
    ({ listId, count }) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('listhaven')
        open.onsuccess = () => {
          const tx = open.result.transaction('tasks', 'readwrite')
          const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
          const key = (i: number) => 'c' + [3844, 62, 1].map((d) => digits[Math.floor(i / d) % 62]).join('')
          for (let i = 1; i <= count; i++) tx.objectStore('tasks').put({ id: `t${i}`, listId, parentId: null, title: `Task ${i}`, done: false, position: key(i), attrs: {} })
          tx.oncomplete = () => (open.result.close(), resolve())
        }
      }),
    { listId, count },
  )
  await page.reload()
  await expect(page.getByRole('button', { name: 'Task 1', exact: true })).toBeVisible()
}
const titles = (page: Page) => page.locator('.slot .ttl').allTextContents()

test('a long press sorts tasks on a phone; near the edge the list scrolls along', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })
  const page = await context.newPage()
  // The heading is hidden on phones, so fill() runs at desktop width first.
  await page.setViewportSize({ width: 1200, height: 800 })
  await fill(page, 1000)
  await page.setViewportSize({ width: 390, height: 800 })

  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x: 150, y }] })
  const middle = async (n: number) => {
    const b = (await page.locator(`[data-drop-id="t${n}"]`).boundingBox())!
    return b.y + b.height / 2
  }

  const from = await middle(1)
  const to = (await middle(3)) + 8
  await touch('touchStart', from)
  await page.waitForTimeout(500)
  for (let i = 1; i <= 6; i++) await touch('touchMove', from + ((to - from) * i) / 6)
  await expect(page.locator('[data-drop="after"]')).toHaveCount(1)
  await touch('touchEnd')
  await expect.poll(async () => (await titles(page)).slice(0, 4)).toEqual(['Task 2', 'Task 3', 'Task 1', 'Task 4'])

  // The rows still glide to their places; a finger put down now would land on the neighbour.
  await page.waitForFunction(() => document.getAnimations().length === 0)
  // Hold at the lower edge: the list scrolls and the task lands far below. No frame may take long.
  await touch('touchStart', await middle(2))
  await page.waitForTimeout(500)
  const box = (await page.locator('.col > .body').boundingBox())!
  const slowest = page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        let last = performance.now()
        const end = last + 1500
        let max = 0
        const step = (now: number) => {
          max = Math.max(max, now - last)
          last = now
          if (now < end) requestAnimationFrame(step)
          else resolve(max)
        }
        requestAnimationFrame(step)
      }),
  )
  await touch('touchMove', box.y + box.height - 60)
  await touch('touchMove', box.y + box.height - 10)
  const worst = await slowest
  await touch('touchEnd')
  await expect.poll(async () => (await titles(page)).indexOf('Task 2')).toBeGreaterThan(20)
  console.log(`dragging in 1,000 tasks: slowest frame ${Math.round(worst)} ms`)
  expect(worst).toBeLessThan(150)
  await context.close()
})

test('subtasks are sorted inside their task', async ({ page }) => {
  await fill(page, 3)
  for (const n of [2, 3]) {
    await page.getByRole('button', { name: `Task ${n}`, exact: true }).focus()
    await page.keyboard.press('Tab')
    await expect(page.locator('.slot')).toHaveCount(4 - n)
  }
  await expect(page.locator('.sr .ttl')).toHaveText(['Task 2', 'Task 3'])

  const from = (await page.locator('.sr').nth(1).boundingBox())!
  const to = (await page.locator('.sr').nth(0).boundingBox())!
  await page.mouse.move(from.x + 60, from.y + from.height / 2)
  await page.mouse.down()
  await page.mouse.move(to.x + 60, to.y + 4, { steps: 8 })
  await page.mouse.up()
  await expect(page.locator('.sr .ttl')).toHaveText(['Task 3', 'Task 2'])
  await expect(page.locator('.slot')).toHaveCount(1)
})

test('several tasks move to another list and back with undo', async ({ page }) => {
  await fill(page, 3)
  await newList(page, 'Packing list')
  await page.getByRole('complementary').getByRole('button', { name: /^Tasks/ }).click()

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Select tasks' }).click()
  await page.getByRole('checkbox', { name: 'Select "Task 1"' }).check()
  await page.getByRole('button', { name: 'Task 3', exact: true }).click()
  await expect(page.getByText('2 selected')).toBeVisible()
  await page.getByRole('button', { name: 'Move to …' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Packing list' }).click()
  await expect.poll(() => titles(page)).toEqual(['Task 2'])
  await page.getByRole('complementary').getByRole('button', { name: /^Packing list/ }).click()
  await expect.poll(() => titles(page)).toEqual(['Task 1', 'Task 3'])
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => titles(page)).toEqual([])

  // One task, from its details.
  await page.getByRole('complementary').getByRole('button', { name: /^Tasks/ }).click()
  await page.getByRole('button', { name: 'Task 2', exact: true }).click()
  await page.getByRole('button', { name: 'Move to …' }).click()
  await page.getByRole('dialog', { name: 'Move to …' }).getByRole('button', { name: 'Packing list' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect.poll(() => titles(page)).toEqual(['Task 1', 'Task 3'])
})

test('a task is dragged to a place in the list beside it, and to a list in the side bar', async ({ page }) => {
  await fill(page, 3)
  const side = page.getByRole('complementary')
  await newList(page, 'Reading / watch list')
  await expect(page.getByRole('heading', { name: 'Reading / watch list' })).toBeVisible()
  await newShoppingList(page)
  await side.getByRole('button', { name: /^Tasks/ }).click()
  await side.getByRole('listitem').filter({ hasText: 'Reading / watch list' }).getByRole('button', { name: 'Show as column' }).click()
  const [left, right] = [page.locator('.col').nth(0), page.locator('.col').nth(1)]
  const inside = (col: typeof left) => col.locator('.slot .ttl').allTextContents()
  const dragTo = async (name: string, x: number, y: number) => {
    const b = (await left.getByRole('button', { name, exact: true }).boundingBox())!
    await page.mouse.move(b.x + 20, b.y + b.height / 2)
    await page.mouse.down()
    await page.mouse.move(x, y, { steps: 8 })
    await expect(page.locator('.drag-label')).toHaveText(name)
    await page.mouse.up()
    await expect(page.locator('.drag-label')).toHaveCount(0)
  }

  const col = (await right.boundingBox())!
  for (const name of ['Task 1', 'Task 2']) {
    await dragTo(name, col.x + 100, col.y + col.height - 40)
    await expect(left.getByRole('button', { name, exact: true })).toHaveCount(0)
  }
  await page.waitForFunction(() => document.getAnimations().length === 0)
  const before = await inside(right)
  const second = (await right.locator('.slot').nth(1).boundingBox())!
  await dragTo('Task 3', second.x + 60, second.y + 4)
  await expect.poll(() => inside(right)).toEqual([before[0], 'Task 3', before[1]])
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect.poll(() => inside(left)).toEqual(['Task 3'])

  const target = (await side.getByRole('button', { name: /^Shopping list/ }).boundingBox())!
  await page.waitForFunction(() => document.getAnimations().length === 0)
  await dragTo('Task 3', target.x + 40, target.y + target.height / 2)
  await side.getByRole('button', { name: /^Shopping list/ }).click()
  await expect(page.getByRole('button', { name: 'Task 3', exact: true })).toBeVisible()
})

test('on a phone the side bar opens at the left edge, to drop a task on a list there', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })
  const page = await context.newPage()
  await page.setViewportSize({ width: 1200, height: 800 })
  await fill(page, 2)
  await newShoppingList(page)
  await page.getByRole('complementary').getByRole('button', { name: /^Tasks/ }).click()
  await page.setViewportSize({ width: 390, height: 800 })
  await page.waitForFunction(() => document.getAnimations().length === 0)

  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x = 0, y = 0) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const row = (await page.locator('[data-drop-id="t1"]').boundingBox())!
  const y = row.y + row.height / 2
  await touch('touchStart', 200, y)
  await page.waitForTimeout(500)
  for (const x of [150, 80, 10]) await touch('touchMove', x, y)
  await expect(page.locator('.side.open')).toBeVisible()
  await page.waitForTimeout(400)
  const target = (await page.getByRole('complementary').getByRole('button', { name: /^Shopping list/ }).boundingBox())!
  await touch('touchMove', target.x + 60, target.y + target.height / 2)
  await touch('touchEnd')
  await expect(page.locator('.side.open')).toHaveCount(0)
  await expect.poll(() => titles(page)).toEqual(['Task 2'])
  await expect(page.getByRole('status')).toContainText('Shopping list')
  await context.close()
})
