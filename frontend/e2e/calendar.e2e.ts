import { expect, test, type Page } from '@playwright/test'
import { drag } from './helpers.js'

// A fixed day in the middle of a month and a week: Wednesday, 13 January 2027.
test.beforeEach(async ({ page }) => {
  await page.clock.setFixedTime(new Date('2027-01-13T10:00'))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
})

async function openCalendar(page: Page, tasks: object[]) {
  const listId = decodeURIComponent(new URL(page.url()).hash.split('/')[2])
  await page.evaluate(
    (rows) =>
      new Promise<void>((resolve) => {
        const open = indexedDB.open('listhaven')
        open.onsuccess = () => {
          const tx = open.result.transaction('tasks', 'readwrite')
          rows.forEach((r, i) => tx.objectStore('tasks').put({ parentId: null, done: false, position: `a${i}`, attrs: {}, ...r }))
          tx.oncomplete = () => (open.result.close(), resolve())
        }
      }),
    tasks.map((x) => ({ listId, ...x })),
  )
  await page.goto('/#/calendar')
  await page.reload()
}
const some = [
  { id: 'rent', title: 'Pay rent', dueDate: '2027-01-04' },
  { id: 'dent', title: 'Dentist', dueDate: '2027-01-13', dueTime: '14:00' },
  { id: 'bin', title: 'Bins', dueDate: '2027-01-14', rrule: 'FREQ=WEEKLY' },
]

test('month: shows days, repeats, moves by keyboard, adds and drags tasks', async ({ page }) => {
  await openCalendar(page, some)
  const cal = page.getByRole('region', { name: 'Calendar' })
  await expect(cal.getByRole('heading', { name: 'January 2027' })).toBeVisible()
  await expect(cal.getByRole('button', { name: 'Wednesday, January 13, due tasks: 1' })).toHaveAttribute('aria-pressed', 'true')
  await expect(cal.getByRole('button', { name: 'Thursday, January 28, due tasks: 1' })).toBeVisible()
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/calendar-month.png' })

  await cal.getByRole('button', { name: /^Wednesday, January 13/ }).focus()
  await page.keyboard.press('ArrowDown')
  await expect(cal.getByRole('region', { name: 'Wednesday, January 20' })).toContainText('Nothing is due on this day.')
  await expect(cal.getByRole('button', { name: 'Wednesday, January 20', exact: true })).toBeFocused()
  await page.keyboard.press('PageDown')
  await expect(cal.getByRole('heading', { name: 'February 2027' })).toBeVisible()
  await cal.getByRole('button', { name: 'Today' }).click()

  await cal.getByRole('button', { name: 'Add task for Wednesday, January 13' }).click()
  await page.getByRole('textbox', { name: 'Add task' }).fill('Buy flowers')
  await page.keyboard.press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const day = cal.getByRole('region', { name: 'Wednesday, January 13' })
  await expect(day.locator('.ttl')).toHaveText(['Dentist', 'Buy flowers'])

  await day.locator('.ttl', { hasText: 'Dentist' }).hover()
  await page.mouse.down()
  await cal.getByRole('button', { name: 'Friday, January 15' }).hover()
  await page.mouse.up()
  await expect(page.getByText('"Dentist" is due on January 15')).toBeVisible()
  await expect(day.locator('.ttl')).toHaveText(['Buy flowers'])
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(day.locator('.ttl')).toHaveText(['Dentist', 'Buy flowers'])
})

test('week: every day with its tasks, dragged by mouse, remembered', async ({ page }) => {
  await openCalendar(page, some)
  await page.getByRole('button', { name: 'Week', exact: true }).click()
  const on = (name: string) => page.getByRole('region', { name, exact: true })
  await expect(on('Wednesday, January 13').locator('.ttl')).toHaveText(['Dentist'])
  await on('Wednesday, January 13').locator('.ttl').hover()
  await page.mouse.down()
  await on('Saturday, January 16').hover()
  await page.mouse.up()
  await expect(on('Saturday, January 16').locator('.ttl')).toHaveText(['Dentist'])
  if (process.env.SHOTS) await page.screenshot({ path: '../.tools/calendar-week.png' })
  await page.reload()
  await page.getByRole('button', { name: 'Next week' }).click()
  await on('Thursday, January 21').getByRole('button', { name: 'Bins' }).click()
  await expect(page.getByRole('dialog', { name: 'Tasks' })).toBeVisible()
})

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 800 }, hasTouch: true })
  test('a swipe over the month turns the page, and nothing is wider than the screen', async ({ page }) => {
    await openCalendar(page, some)
    const cal = page.getByRole('region', { name: 'Calendar' })
    await expect(cal.locator('.ttl')).toHaveText(['Dentist'])
    if (process.env.SHOTS) await page.screenshot({ path: '../.tools/calendar-phone.png' })
    await drag(page, [300, 250], [120, 252])
    await expect(cal.getByRole('heading', { name: 'February 2027' })).toBeVisible()
    await drag(page, [120, 250], [300, 252])
    await expect(cal.getByRole('heading', { name: 'January 2027' })).toBeVisible()
    await cal.getByRole('button', { name: 'Week', exact: true }).click()
    if (process.env.SHOTS) await page.screenshot({ path: '../.tools/calendar-phone-week.png' })
    await expect(page.locator('html')).toHaveJSProperty('scrollWidth', 390)
  })
})
