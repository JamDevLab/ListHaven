import { expect, test } from '@playwright/test'

// A list must stay usable with 10,000 tasks.
const COUNT = Number(process.env.PERF_COUNT ?? 10_000)

test('a list with 10,000 tasks loads and reacts quickly', async ({ page }) => {
  test.setTimeout(120_000)
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  const listId = decodeURIComponent(new URL(page.url()).hash.split('/')[2])

  // Write straight into IndexedDB: 10,000 clicks would take minutes.
  await page.evaluate(
    ({ listId, count }) =>
      new Promise<void>((resolve, reject) => {
        const open = indexedDB.open('listhaven')
        open.onerror = () => reject(open.error)
        open.onsuccess = () => {
          const tx = open.result.transaction('tasks', 'readwrite')
          const digits = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz'
          // Valid fractional index keys: "c" + three base-62 digits.
          const key = (i: number) => 'c' + [3844, 62, 1].map((d) => digits[Math.floor(i / d) % 62]).join('')
          for (let i = 0; i < count; i++) {
            tx.objectStore('tasks').put({
              id: `perf-${i}`,
              listId,
              parentId: null,
              title: `Task ${i + 1}`,
              done: i % 10 === 0,
              position: key(i),
              attrs: {},
            })
          }
          tx.oncomplete = () => resolve()
          tx.onerror = () => reject(tx.error)
        }
      }),
    { listId, count: COUNT },
  )

  // Timing happens inside the page: Playwright's role locators walk every row and would measure themselves.
  const appears = (selector: string) =>
    page.evaluate(
      (selector) =>
        new Promise<number>((resolve) => {
          const check = () => (document.querySelector(selector) ? resolve(performance.now()) : requestAnimationFrame(check))
          check()
        }),
      selector,
    )
  const checkbox = '[aria-label="Mark \\"Task 2\\" as done"]'

  await page.reload()
  // performance.now() counts from the start of the page load.
  const load = await appears(checkbox)

  const toggle = await page.evaluate(
    (selector) =>
      new Promise<number>((resolve) => {
        // The done counter changing is the reaction; the row's closing animation is not counted.
        const fold = () => document.querySelector('.fold')?.textContent
        const before = fold()
        const start = performance.now()
        ;(document.querySelector(selector) as HTMLElement).click()
        const check = () => (fold() === before ? requestAnimationFrame(check) : resolve(performance.now() - start))
        check()
      }),
    checkbox,
  )
  await expect(page.getByText('Task 3', { exact: true })).toBeVisible()

  // Only a first page of rows is on screen; scrolling to the end brings the next page.
  const rows = page.locator('.task')
  const before = await rows.count()
  await rows.last().scrollIntoViewIfNeeded()
  await expect.poll(() => rows.count()).toBeGreaterThan(before)

  // Search over everything: from the last typed letter to the first results.
  await page.getByRole('button', { name: 'Search', exact: true }).click()
  await expect(page.getByRole('searchbox')).toBeFocused()
  const search = await page.evaluate(
    () =>
      new Promise<number>((resolve) => {
        const input = document.querySelector<HTMLInputElement>('input[type=search]')!
        // The tasks load when the page opens; typing earlier waits for them.
        const start = performance.now()
        input.value = 'task 99'
        input.dispatchEvent(new Event('input', { bubbles: true }))
        const check = () => (document.querySelector('.scroll .task') ? resolve(performance.now() - start) : requestAnimationFrame(check))
        check()
      }),
  )

  console.log(`${COUNT} tasks: search ${Math.round(search)} ms`)
  expect(search).toBeLessThan(1000)
  console.log(`${COUNT} tasks: load ${Math.round(load)} ms, mark done ${Math.round(toggle)} ms`)
  expect(load).toBeLessThan(1000)
  expect(toggle).toBeLessThan(500)
})
