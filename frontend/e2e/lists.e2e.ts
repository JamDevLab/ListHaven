import { expect, test, type Locator, type Page } from '@playwright/test'
import { newShoppingList, newList } from './helpers.js'

async function addTasks(page: Page, ...titles: string[]) {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })
  for (const title of titles) {
    await input.fill(title)
    await input.press('Enter')
    await expect(page.getByRole('button', { name: new RegExp(`^${title}`) })).toBeVisible()
  }
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
}

test('first start shows only the task list', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect.poll(() => sidebarNames(page)).toEqual(['Tasks'])
})

test('New list asks for name and type; Escape creates nothing, an empty name takes that of the type', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New list' }).click()
  const dialog = page.getByRole('dialog', { name: 'New list' })
  await expect(dialog.getByRole('radio')).toHaveCount(8)
  await expect(dialog.getByRole('radio', { name: 'Task list' })).toBeChecked()
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeFocused()
  await page.keyboard.type('Never made')
  await page.keyboard.press('Escape')
  await expect(dialog).toHaveCount(0)
  await expect.poll(() => sidebarNames(page)).toEqual(['Tasks'])

  await page.getByRole('button', { name: 'New list' }).click()
  await page.keyboard.type(' Garden ')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('heading', { name: 'Garden' })).toBeVisible()
  await newList(page, 'Packing list')
  await expect(page.getByRole('heading', { name: 'Packing list' })).toBeVisible()
  await expect.poll(() => sidebarNames(page)).toEqual(['Tasks', 'Garden', 'Packing list'])
  // The packing type shows in the list's options.
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await expect(page.getByRole('dialog', { name: 'List settings' }).getByRole('combobox', { name: 'List type' })).toHaveValue('packing')
})

test('a pasted watching order becomes a list, films and series mixed in one order', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New list' }).click()
  const dialog = page.getByRole('dialog', { name: 'New list' })
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Saga')
  await dialog.getByRole('radio', { name: 'Reading / watch list' }).check()
  await dialog.getByRole('button', { name: 'Paste entries' }).click()
  const paste = page.getByRole('dialog', { name: 'Paste entries' })
  await expect(paste.getByRole('textbox')).toBeFocused()
  await paste.getByRole('textbox').fill('1. First film\n2. A series\n\n3. Second film')
  await expect(paste.getByText('Entries: 3')).toBeVisible()
  await paste.getByRole('button', { name: 'Use these' }).click()
  await expect(paste).toHaveCount(0)
  await expect(dialog.getByRole('button', { name: 'Entries: 3' })).toBeVisible()
  await dialog.getByRole('button', { name: 'Create' }).click()
  const titles = page.locator('[data-list] .ttl')
  await expect(titles).toHaveText(['First film', 'A series', 'Second film'])

  // Once the kinds are set the list has groups, unless it is told to keep one order.
  for (const [title, kind] of [['First film', 'Film'], ['A series', 'Series'], ['Second film', 'Film']]) {
    await page.getByRole('button', { name: new RegExp(`^${title}`) }).click()
    await page.getByRole('group', { name: 'Kind' }).getByRole('button', { name: kind }).click()
    await page.keyboard.press('Escape')
  }
  await expect(titles).toHaveText(['First film', 'Second film', 'A series'])
  const grouped = page.getByRole('menuitemcheckbox', { name: 'Group by Kind' })
  await page.getByRole('button', { name: 'List menu' }).click()
  await grouped.click()
  await expect(titles).toHaveText(['First film', 'A series', 'Second film'])
  await page.getByRole('button', { name: 'List menu' }).click()
  await expect(grouped).not.toBeChecked()
  await grouped.click()
  await expect(titles).toHaveText(['First film', 'Second film', 'A series'])
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await page.getByRole('button', { name: 'Order and clean-up' }).click()
  await page.getByRole('combobox', { name: 'Order' }).selectOption({ label: 'One order for everything' })
  await expect(titles).toHaveText(['First film', 'A series', 'Second film'])
  await expect(page.getByRole('button', { name: /^A series Series/ })).toHaveCount(1)
  await page.keyboard.press('Escape')
  await page.keyboard.press('Escape')
  await expect(page.getByRole('dialog')).toHaveCount(0)

  // The own rating stands at the end of the row, also once the entry is done.
  await page.getByRole('button', { name: /^A series/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: '★★★★', exact: true }).click()
  await page.keyboard.press('Escape')
  await expect(page.getByRole('img', { name: 'Rating: 4 of 5' })).toHaveText('4/5')
  if (process.env.SHOTS) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: '../.tools/saga.png' })
    await page.setViewportSize({ width: 390, height: 780 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: '../.tools/saga-phone.png' })
  }
})

test('several lines pasted into the add field or from the menu go into the list', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Thor')
  /** What a browser hands over for text copied from a web page: the plain text has no bullets and no addresses. */
  const pasteInto = (field: Locator, plain: string, html = '') =>
    field.evaluate((el, [plain, html]) => {
      const data = new DataTransfer()
      data.setData('text/plain', plain)
      if (html) data.setData('text/html', html)
      el.dispatchEvent(new ClipboardEvent('paste', { clipboardData: data, bubbles: true, cancelable: true }))
    }, [plain, html])
  const paste = page.getByRole('dialog', { name: 'Paste entries' })
  const titles = page.locator('[data-list] .ttl')

  await page.getByRole('button', { name: 'Add task' }).click()
  await pasteInto(
    page.locator('#add-title'),
    'Phase 2\nIron Man 3 (2013)\nThor\nDaredevil',
    '<h3>Phase 2</h3>\n<ul>\n <li>„<a href="https://example.org/iron-man">Iron\n Man 3</a>“ (2013)</li><li><p>Thor</p></li><li>Daredevil<script>x</script></li></ul>',
  )
  await expect(paste.getByRole('checkbox')).toHaveCount(4)
  await expect(paste.getByRole('checkbox', { name: 'Phase 2 heading' })).not.toBeChecked()
  await expect(paste.getByRole('checkbox', { name: 'Iron Man 3 (2013) example.org' })).toBeChecked()
  await expect(paste.getByRole('checkbox', { name: 'Thor already on the list' })).not.toBeChecked()
  await expect(paste.getByText('Entries: 2')).toBeVisible()
  if (process.env.SHOTS) {
    await page.waitForTimeout(400)
    await page.screenshot({ path: '../.tools/paste.png' })
    await page.setViewportSize({ width: 390, height: 780 })
    await page.waitForTimeout(400)
    await page.screenshot({ path: '../.tools/paste-phone.png' })
    await page.setViewportSize({ width: 1280, height: 800 })
  }
  await paste.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(titles).toHaveText(['Thor', 'Iron Man 3 (2013)', 'Daredevil'])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(titles).toHaveText(['Thor'])

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Paste entries' }).click()
  await expect(paste.getByRole('button', { name: 'Add', exact: true })).toBeDisabled()
  await paste.getByRole('textbox').fill('Loki\nHulk')
  await paste.getByRole('checkbox', { name: 'Hulk' }).uncheck()
  await paste.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(titles).toHaveText(['Thor', 'Loki'])

  // A CSV file: refused without titles, otherwise its table is in the field and its columns are kept.
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'Paste entries' }).click()
  const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await paste.locator('input[type=file]').setInputFiles(file('a.csv', 'x,y\n1,2\n'))
  await expect(paste.getByRole('alert')).toHaveText('a.csv: there is no title column in it.')
  await paste.locator('input[type=file]').setInputFiles(file('one.csv', 'title\nWong\n'))
  await expect(paste.getByRole('checkbox')).toHaveCount(1)
  await paste.locator('input[type=file]').setInputFiles(file('b.csv', 'title,url,tags,due\nAnt-Man,https://example.org/a,film,2030-01-02\nLoki,,,\n'))
  await expect(paste.getByRole('alert')).toHaveCount(0)
  await expect(paste.getByRole('checkbox', { name: /^Ant-Man .*2030.* film .*example.org/ })).toBeChecked()
  if (process.env.SHOTS) await page.waitForTimeout(400).then(() => page.screenshot({ path: '../.tools/paste-csv.png' }))
  await paste.getByRole('button', { name: 'Add', exact: true }).click()
  await expect(titles).toHaveText(['Thor', 'Loki', 'Ant-Man'])
  await expect(page.locator('[data-task-id]', { hasText: 'Ant-Man' })).toContainText('film')

  // One line is typed text, as before.
  await page.getByRole('button', { name: 'Add task' }).click()
  await pasteInto(page.locator('#add-title'), 'Only one line')
  await expect(paste).toHaveCount(0)
})

test('what is typed right after Enter is the next task, not lost', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).click()
  await page.locator('#add-title').evaluate(async (el: HTMLInputElement) => {
    const type = (text: string) => ((el.value = text), el.dispatchEvent(new Event('input', { bubbles: true })))
    type('One')
    await Promise.resolve()
    el.form!.requestSubmit()
    type('Two') // while "One" is still being saved
  })
  await expect(page.locator('[data-list] .ttl')).toHaveText(['One'])
  await expect(page.locator('#add-title')).toHaveValue('Two')
  await page.keyboard.press('Enter')
  await expect(page.locator('[data-list] .ttl')).toHaveCount(2)
  await page.locator('#add-title').evaluate(async (el: HTMLInputElement) => {
    for (const text of ['Three today', 'Four', 'Five', 'Six']) {
      el.value = text
      el.dispatchEvent(new Event('input', { bubbles: true }))
      await Promise.resolve()
      el.form!.requestSubmit()
    }
  })
  await expect(page.locator('[data-list] .ttl')).toHaveText(['Six', 'Five', 'Four', 'Three', 'Two', 'One'])
  await expect(page.locator('[data-list] .meta .today')).toHaveCount(1)
})

test('a deleted task can be restored in the list settings', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Call Tom')
  await page.getByRole('button', { name: /^Call Tom/ }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('button', { name: /^Call Tom/ })).toHaveCount(0)
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const settings = page.getByRole('dialog', { name: 'List settings' })
  await settings.getByRole('button', { name: 'Deleted tasks 1' }).click()
  const trash = page.getByRole('dialog', { name: 'Deleted tasks' })
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/trash.png' })
  await trash.getByRole('button', { name: 'Restore Call Tom' }).click()
  await expect(trash.getByText('No deleted tasks.')).toBeVisible()
  await trash.getByRole('button', { name: 'Close' }).click()
  await settings.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: /^Call Tom/ })).toBeVisible()
})

test('a dialog opened again while it still fades out can be used', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Shopping list')
  const openSettings = async () => {
    await page.getByRole('button', { name: 'List menu' }).click()
    await page.getByRole('menuitem', { name: 'List settings' }).click()
  }
  await openSettings()
  await page.evaluate(async () => {
    const click = (selector: string) => document.querySelector<HTMLElement>(selector)!.click()
    click('dialog button[aria-label="Close"]')
    await new Promise((r) => setTimeout(r, 30))
    click('button[aria-label="List menu"]')
    await new Promise((r) => setTimeout(r, 30))
    ;[...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find((x) => x.textContent!.includes('List settings'))!.click()
  })
  const settings = page.getByRole('dialog', { name: 'List settings' })
  await settings.getByRole('textbox', { name: 'Name', exact: true }).fill('Market', { timeout: 3000 })
  await expect.poll(() => page.evaluate(() => document.querySelector('dialog')!.matches(':modal'))).toBe(true)
  await settings.getByRole('button', { name: 'Close' }).click()
  await expect(page.locator('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Market' })).toBeVisible()
})

test('an address with an unknown list falls back to the first list', async ({ page }) => {
  await page.goto('/#/list/gone')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
})

test('added and done tasks survive a reload', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Buy stamps', 'Call the bank')
  await page.getByRole('checkbox', { name: 'Mark "Buy stamps" as done' }).click()
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('button', { name: /Call the bank/ })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Done (1)' })).toBeVisible()
})

test('Tab makes a task a subtask of the task above, Shift+Tab undoes it', async ({ page }) => {
  await page.goto('/')
  // New tasks go on top, so "Parent" ends up above "Child".
  await addTasks(page, 'Child', 'Parent')
  await page.getByRole('button', { name: /^Child/ }).focus()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('0 of 1 subtasks done')).toBeVisible()

  await page.reload()
  await expect(page.getByLabel('0 of 1 subtasks done')).toBeVisible()
  await page.getByRole('button', { name: 'Show subtasks' }).click()
  await page.getByRole('button', { name: /^Child/ }).focus()
  await page.keyboard.press('Shift+Tab')
  await expect(page.getByLabel('0 of 1 subtasks done')).toHaveCount(0)
})

test('starts without a network after the first visit', async ({ page, context }) => {
  await page.goto('/')
  await addTasks(page, 'Works offline')
  // The service worker has cached the app once it controls the page.
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.reload()
  await expect.poll(() => page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect(page.getByRole('button', { name: /^Works offline/ })).toBeVisible()
})

test('a new list can be renamed and stays after a reload', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Task list')
  await expect(page.getByRole('heading', { name: 'Task list' })).toBeVisible()
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const settings = page.getByRole('dialog', { name: 'List settings' })
  await settings.getByRole('textbox', { name: 'Name' }).fill('Trip')
  await settings.getByRole('textbox', { name: 'Name' }).press('Enter')
  await settings.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('heading', { name: 'Trip' })).toBeVisible()

  await page.reload()
  await expect(page.getByRole('heading', { name: 'Trip' })).toBeVisible()
  await expect(page.getByRole('complementary').getByRole('button', { name: 'Trip' })).toBeVisible()
})

test('deleting is immediate and can be undone', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Keep me', 'Delete me')

  await page.getByRole('button', { name: /^Delete me/ }).focus()
  await page.keyboard.press('Delete')
  await expect(page.getByRole('button', { name: /^Delete me/ })).toHaveCount(0)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('button', { name: /^Delete me/ })).toBeVisible()

  await page.getByRole('button', { name: /^Delete me/ }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('button', { name: /^Delete me/ })).toHaveCount(0)
  await expect(page.getByRole('status')).toContainText('"Delete me" deleted')
  await expect(page.getByRole('status')).toHaveCount(0, { timeout: 10_000 })
  await page.reload()
  await expect(page.getByRole('button', { name: /^Delete me/ })).toHaveCount(0)
})

test('a task with subtasks asks first, then still offers undo', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Child', 'Parent')
  await page.getByRole('button', { name: /^Child/ }).focus()
  await page.keyboard.press('Tab')

  await page.getByRole('button', { name: /^Parent/ }).focus()
  await page.keyboard.press('Delete')
  const ask = page.getByRole('dialog', { name: 'Also delete subtasks (1)?' })
  await ask.getByRole('button', { name: 'Cancel' }).click()
  await expect(page.getByRole('button', { name: /^Parent/ })).toBeVisible()

  await page.getByRole('button', { name: /^Parent/ }).focus()
  await page.keyboard.press('Delete')
  await ask.getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByRole('button', { name: /^Parent/ })).toHaveCount(0)
  await page.keyboard.press('Control+z')
  await expect(page.getByRole('button', { name: /^Parent/ })).toBeVisible()
  await expect(page.getByLabel('0 of 1 subtasks done')).toBeVisible()
})

test('a list can be switched to shopping, deleted and brought back', async ({ page }) => {
  await page.goto('/')
  await newList(page, 'Task list')
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const settings = page.getByRole('dialog', { name: 'List settings' })
  await settings.getByRole('combobox', { name: 'List type' }).selectOption('shopping')
  await settings.getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: 'Add item' })).toBeVisible()

  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await settings.getByRole('button', { name: 'Delete list' }).click()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Task list', exact: true })).toHaveCount(0)
  await page.getByRole('status').getByRole('button', { name: 'Undo' }).click()
  await expect(page.getByRole('navigation').getByRole('button', { name: 'Task list', exact: true })).toBeVisible()
})

test('the phone back button closes the add dialog', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Add task' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
})

test('after a reload with the add dialog open, Back goes to the previous list', async ({ page }) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await newShoppingList(page)
  await page.getByRole('button', { name: /^Add/ }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Shopping list' })).toBeVisible()
  await page.goBack()
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
})

const sidebarNames = (page: import('@playwright/test').Page) => page.locator('aside [data-list-id] .nm').allTextContents()

test('lists can be reordered in the sidebar by dragging with the mouse', async ({ page }) => {
  await page.goto('/')
  await newShoppingList(page)
  await expect.poll(() => sidebarNames(page)).toEqual(['Tasks', 'Shopping list'])
  const from = await page.locator('aside [data-list-id]', { hasText: 'Shopping list' }).boundingBox()
  const to = await page.locator('aside [data-list-id]', { hasText: 'Tasks' }).boundingBox()
  await page.mouse.move(from!.x + 20, from!.y + from!.height / 2)
  await page.mouse.down()
  await page.mouse.move(to!.x + 20, to!.y + 4, { steps: 8 })
  await page.mouse.up()
  await expect.poll(() => sidebarNames(page)).toEqual(['Shopping list', 'Tasks'])
  // The drop is not a click: the open list stays the same.
  await expect(page.getByRole('heading', { name: 'Shopping list' })).toBeVisible()
  await page.reload()
  await expect.poll(() => sidebarNames(page)).toEqual(['Shopping list', 'Tasks'])
})

test('on touch, a long press picks a list up', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, viewport: { width: 1200, height: 800 } })
  const page = await context.newPage()
  await page.goto('/')
  await newShoppingList(page)
  await expect.poll(() => sidebarNames(page)).toEqual(['Tasks', 'Shopping list'])
  const from = (await page.locator('aside [data-list-id]', { hasText: 'Shopping list' }).boundingBox())!
  const to = (await page.locator('aside [data-list-id]', { hasText: 'Tasks' }).boundingBox())!
  const cdp = await context.newCDPSession(page)
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number, y: number) =>
    cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] })
  const drag = async (wait: number) => {
    await touch('touchStart', from.x + 20, from.y + from.height / 2)
    await page.waitForTimeout(wait)
    for (let i = 1; i <= 6; i++) await touch('touchMove', from.x + 20, from.y + from.height / 2 - ((from.y - to.y + from.height / 2 - 4) * i) / 6)
    await touch('touchEnd', 0, 0)
  }
  // A quick swipe is a scroll, not a drag.
  await drag(0)
  await page.waitForTimeout(300)
  expect(await sidebarNames(page)).toEqual(['Tasks', 'Shopping list'])
  await drag(500)
  await expect.poll(() => sidebarNames(page)).toEqual(['Shopping list', 'Tasks'])
  await context.close()
})

test('rows animate after the user changes tasks, not when the list loads', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Water plants', 'Feed cat')
  await expect(page.locator('dialog')).toHaveCount(0) // its fade-out is an animation too
  // Svelte runs its transitions as plain Web Animations (CSS animations and transitions are subclasses).
  const playing = () =>
    page.evaluate(() => document.getAnimations().filter((a) => !(a instanceof CSSAnimation || a instanceof CSSTransition)).length)
  await page.getByRole('checkbox', { name: 'Mark "Feed cat" as done' }).click()
  await expect.poll(playing, { intervals: [10] }).toBeGreaterThan(0)

  await page.reload()
  await expect(page.getByRole('button', { name: /Water plants/ })).toBeVisible()
  expect(await playing()).toBe(0)
  // Opening the done section is not a task change either.
  await page.getByRole('button', { name: 'Done (1)' }).click()
  await expect(page.getByRole('button', { name: /Feed cat/ })).toBeVisible()
  expect(await playing()).toBe(0)
})

test('task details show when a task was created and done', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Pay rent')
  await page.getByRole('checkbox', { name: 'Mark "Pay rent" as done' }).click()
  await page.getByRole('button', { name: 'Done (1)' }).click()
  await page.locator('[data-task-id]', { hasText: 'Pay rent' }).click()
  await expect(page.getByRole('dialog')).toContainText(/Created .+ · Done /)
})

test('a viewer sees the list read-only but can still star', async ({ page }) => {
  await page.goto('/')
  await addTasks(page, 'Look only')
  const setRole = (role: string) =>
    page.evaluate(
      (role) =>
        new Promise<void>((resolve, reject) => {
          const open = indexedDB.open('listhaven')
          open.onerror = () => reject(open.error)
          open.onsuccess = () => {
            const store = open.result.transaction('listMembers', 'readwrite').objectStore('listMembers')
            const all = store.getAll()
            all.onsuccess = () => {
              // The first member row belongs to the open "Tasks" list (sidebar order).
              const rows = (all.result as { sortKey: string }[]).sort((a, b) => (a.sortKey < b.sortKey ? -1 : 1))
              store.put({ ...rows[0], role })
              store.transaction.oncomplete = () => (open.result.close(), resolve())
            }
          }
        }),
      role,
    )

  await setRole('viewer')
  await page.reload() // Dexie does not see writes made behind its back
  await expect(page.getByText('View only')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Add task' })).toHaveCount(0)
  await expect(page.getByRole('checkbox', { name: 'Mark "Look only" as done' })).toBeDisabled()
  await page.getByRole('button', { name: /^Look only/ }).click()
  await expect(page.getByRole('textbox', { name: 'Title' })).toBeDisabled()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('button', { name: 'Star' }).click()
  await expect(dialog.getByRole('button', { name: 'Star' })).toHaveAttribute('aria-pressed', 'true')
  await dialog.getByRole('button', { name: 'Close' }).click()

  await setRole('editor')
  await page.reload()
  await expect(page.getByRole('button', { name: 'Add task' }).first()).toBeVisible()
})

test('with "Read the quantity from the title" off, "1/2 Graubrot" stays the title', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'Options' }).first().click()
  await page.getByRole('button', { name: /^General/ }).click()
  await page.getByRole('checkbox', { name: /Read the quantity from the title/ }).uncheck()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await page.getByRole('button', { name: 'Back', exact: true }).click()
  await newShoppingList(page)
  await page.getByRole('button', { name: 'Add item' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add item' })
  await input.fill('1/2 Graubrot')
  await input.press('Enter')
  await expect(page.getByRole('button', { name: /^1\/2 Graubrot/ })).toBeVisible()
})

test('gives a new list its settings right away', async ({ page }) => {
  await page.goto('/')
  await page.getByRole('button', { name: 'New list' }).click()
  const dialog = page.getByRole('dialog', { name: 'New list' })
  await dialog.getByRole('radio', { name: 'Shopping list' }).check()
  await dialog.getByRole('textbox', { name: 'Name' }).fill('Market')
  await dialog.getByRole('button', { name: 'Choose icon' }).click()
  await page.getByRole('dialog', { name: 'Choose icon' }).getByRole('button', { name: 'strawberry', exact: true }).click()
  await dialog.getByRole('button', { name: 'More settings' }).click()
  await dialog.getByLabel('New tasks').selectOption('bottom')
  await dialog.getByLabel('List group').selectOption('New group…')
  await page.getByRole('dialog', { name: 'New group' }).getByRole('textbox').fill('Food')
  await page.keyboard.press('Enter')
  await expect(dialog.getByLabel('List group').locator('option:checked')).toHaveText('Food')
  await dialog.getByRole('button', { name: 'Create' }).click()

  await expect(page.getByRole('heading', { name: 'Market' })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Food', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  await page.getByText('Order and clean-up').click()
  await expect(page.getByLabel('New tasks')).toHaveValue('bottom')
})

test('on a phone the add window grows for its further options and shrinks again', async ({ page }) => {
  await page.goto('/')
  await newShoppingList(page)
  await page.setViewportSize({ width: 390, height: 800 })
  await page.getByRole('button', { name: 'Add item' }).click()
  const dialog = page.getByRole('dialog', { name: /^Add item/ })
  const height = async () => (await dialog.boundingBox())!.height
  await dialog.getByRole('button', { name: 'More options' }).click()
  await expect.poll(height).toBeGreaterThan(700)
  await expect(dialog.getByRole('button', { name: 'Add date/time' })).toBeInViewport({ ratio: 1 })
  await dialog.getByRole('button', { name: 'More options' }).click()
  await expect.poll(height).toBeLessThan(560)
})

test('keeps the buttons of a window above the on-screen keyboard', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 })
  await page.goto('/')
  await page.getByRole('button', { name: 'Show lists' }).click()
  await page.getByRole('button', { name: 'New list' }).click()
  // Chrome on Android makes the page smaller by the keyboard.
  await page.setViewportSize({ width: 390, height: 440 })
  const dialog = page.getByRole('dialog', { name: 'New list' })
  await expect(dialog.getByRole('button', { name: 'Create' })).toBeInViewport({ ratio: 1 })
  await expect(dialog.getByRole('textbox', { name: 'Name' })).toBeInViewport({ ratio: 1 })
  expect((await dialog.boundingBox())!.height).toBeGreaterThan(400)
  // Safari lays it over the page (keyboard.ts).
  await page.setViewportSize({ width: 390, height: 800 })
  await page.evaluate(() => {
    Object.defineProperty(visualViewport, 'height', { value: 440 })
    visualViewport!.dispatchEvent(new Event('resize'))
  })
  await expect
    .poll(async () => {
      const box = (await dialog.boundingBox())!
      return [box.y >= 0, Math.round(box.y + box.height)]
    })
    .toEqual([true, 440])
})

test('a Todoist export becomes a list, and a file without titles is refused', async ({ page }) => {
  await page.goto('/#/settings/data')
  const input = page.locator('input[type=file][accept*=csv]')
  const file = (name: string, text: string) => ({ name, mimeType: 'text/csv', buffer: Buffer.from(text) })
  await input.setInputFiles(file('a.csv', 'x,y\n1,2\n'))
  await expect(page.getByText('a.csv: there is no title column in it.')).toBeVisible()
  await input.setInputFiles([file('Home [123].csv', 'TYPE,CONTENT,PRIORITY,INDENT,DATE\ntask,Call the plumber @urgent,1,1,\ntask,Buy a seal,4,2,\n'), file('Garden.csv', 'title\nWater\n')])
  await expect(page.getByRole('dialog')).toContainText('Lists: 2 · Tasks: 3')
  await page.getByRole('dialog').getByRole('button', { name: 'Import' }).click()
  await expect(page.getByRole('heading', { name: 'Home' })).toBeVisible()
  await expect(page.locator('[data-task-id]', { hasText: 'Call the plumber' })).toContainText('urgent')
  await expect(page.locator('aside').getByText('Garden')).toBeVisible()
})
