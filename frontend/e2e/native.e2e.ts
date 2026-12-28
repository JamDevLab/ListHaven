import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import { newList } from './helpers.js'

// The pages Android opens without the app: the share window and the background sync, with a stand-in for the Java side.
type Calls = [name: string, value?: string][]

async function serveApp(context: BrowserContext) {
  await context.route('https://localhost/**', async (route) => {
    const url = new URL(route.request().url())
    if (url.pathname.startsWith('/api/')) return route.abort()
    const response = await route.fetch({ url: `http://127.0.0.1:4173${url.pathname}` })
    // The app's files come from the APK, without the server's policy that allows its own address only.
    const { 'content-security-policy': _, ...headers } = response.headers()
    await route.fulfill({ response, headers })
  })
}

/** The app itself, with a backup plugin that has nothing to do. */
async function openApp(page: Page) {
  await page.addInitScript(() =>
    Object.assign(window, {
      androidBridge: {},
      Capacitor: {
        PluginHeaders: [{ name: 'Backup', methods: [{ name: 'status', rtype: 'promise' }] }, { name: 'App', methods: [{ name: 'addListener' }] }],
        nativePromise: async () => ({}),
        nativeCallback: (_plugin: string, _method: string, { eventName }: { eventName: string }, call: unknown) => (Object.assign(window, { [eventName]: call }), 'id'),
      },
    }),
  )
  await page.goto('https://localhost/')
  await expect(page.getByRole('heading', { name: 'Tasks' })).toBeVisible()
}

async function openHosted(context: BrowserContext, page: string, shared = {}, toggles = {}): Promise<Page> {
  const hosted = await context.newPage()
  await hosted.setViewportSize({ width: 400, height: 800 })
  await hosted.addInitScript(({ shared, toggles }) => {
    const calls: Calls = []
    const note = (name: string) => (value?: string) => void calls.push(value === undefined ? [name] : [name, value])
    Object.assign(window, {
      calls,
      ListHavenHost: { shared: () => JSON.stringify(shared), syncSoon: note('syncSoon'), schedule: note('schedule'), news: note('news'), stop: note('stop'), done: note('done'), showWidgets: note('showWidgets'), showInCalendar: note('showInCalendar'), widgetToggled: note('widgetToggled'), widgetToggles: () => JSON.stringify(toggles) },
    })
  }, { shared, toggles })
  await hosted.goto(`https://localhost/?page=${page}`)
  return hosted
}
const allCalls = (page: Page) => page.evaluate(() => (window as unknown as { calls: Calls }).calls)
const calls = async (page: Page) => (await allCalls(page)).filter(([name]) => !name.startsWith('show'))

/** Writes device data the way a signed-in app leaves it. */
const signIn = (page: Page) =>
  page.evaluate(async () => {
    const { name } = (await indexedDB.databases())[0]
    await new Promise<void>((resolve, reject) => {
      const open = indexedDB.open(name!)
      open.onsuccess = () => {
        const tx = open.result.transaction('syncMeta', 'readwrite')
        const origin = crypto.randomUUID()
        for (const [key, value] of Object.entries({ accountId: 'me', server: 'https://lists.test', token: 'secret', origin, hlc: `${'0'.repeat(15)}:00000:${origin}` }))
          tx.objectStore('syncMeta').put({ key, value })
        tx.oncomplete = () => (open.result.close(), resolve())
        tx.onerror = () => reject(tx.error)
      }
    })
  })

test('share window: saves into the chosen list, closes, and the open app shows the task', async ({ context, page }) => {
  await serveApp(context)
  await openApp(page)
  await newList(page, 'Shopping list')
  await expect(page.getByRole('heading', { name: 'Shopping list' })).toBeVisible()

  const first = await openHosted(context, 'share', { subject: 'Bread recipe', text: 'https://example.org/bread' })
  const dialog = first.getByRole('dialog')
  await expect(dialog.getByRole('textbox', { name: 'Add task' })).toHaveValue('Bread recipe')
  await expect(dialog.getByLabel('Note')).toHaveValue('')
  await expect(dialog.getByLabel('Link')).toHaveValue('https://example.org/bread')
  await dialog.getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(() => calls(first)).toEqual([['done']]) // no account: nothing to sync

  // The next share starts fresh; the list can be changed without losing the title.
  const second = await openHosted(context, 'share', { text: 'Milk' })
  await expect(second.getByLabel('Note')).toHaveCount(0)
  await second.getByLabel('List').selectOption({ label: 'Shopping list' })
  await second.getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(() => calls(second)).toEqual([['done']])
  await expect(page.locator('[data-task-id]', { hasText: 'Milk' })).toBeVisible()
  await page.locator('[data-list-id]').first().click()
  await expect(page.getByRole('link', { name: 'Open link: example.org' })).toHaveAttribute('href', 'https://example.org/bread')
  await page.screenshot({ path: '../.tools/link-row.png' })

  const third = await openHosted(context, 'share', { text: 'x' })
  await expect(third.getByLabel('List').locator('option:checked')).toHaveText('Shopping list') // the last choice
  await third.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect.poll(() => calls(third)).toEqual([['done']])
})

test('share window with an account: the task is recorded for the sync', async ({ context, page }) => {
  await serveApp(context)
  await context.route('https://lists.test/**', (route) => route.abort())
  await openApp(page)
  await signIn(page)
  await page.close()

  const shared = await openHosted(context, 'share', { text: 'Milk' })
  await shared.getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(() => calls(shared)).toEqual([['syncSoon'], ['done']])

  let pushed = ''
  await context.route('https://lists.test/**', (route) => {
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: { ...cors, 'access-control-allow-headers': 'authorization,content-type,x-listhaven-token' } })
    if (route.request().url().includes('/push')) {
      pushed = route.request().postData()!
      return route.fulfill({ headers: cors, json: { results: JSON.parse(pushed).changes.map(() => ({ status: 'accepted' })) } })
    }
    // A reminder set on the PC, for a task made there.
    const hlc = `${String(Date.now()).padStart(15, '0')}:00000:pc`
    const change = (entity: string, id: string, field: string, value: unknown) => ({ entity, id, field, value, hlc })
    const listId = JSON.parse(pushed).changes.find((c: { field: string }) => c.field === 'listId').value
    const changes = [
      change('tasks', 'pc-task', 'listId', listId),
      change('tasks', 'pc-task', 'title', 'Call the dentist'),
      change('reminders', 'pc-task:me', 'remindAt', Date.now() + 3600_000),
    ]
    return route.fulfill({ headers: cors, json: { changes, cursor: 9, more: false } })
  })
  const sync = await openHosted(context, 'sync')
  await expect.poll(async () => (await calls(sync)).map(([name]) => name)).toEqual(['schedule', 'done'])
  expect(pushed).toContain('Milk')
  const [planned] = JSON.parse((await calls(sync))[0][1]!)
  expect(planned).toMatchObject({ title: 'Call the dentist', body: 'Tasks', taskId: 'pc-task', done: 'Done', move: 'Move' })
  expect(planned.at).toBeGreaterThan(Date.now())
})

test('a server that is older than the app: said once until the app starts again', async ({ context, page }) => {
  await serveApp(context)
  let asked = 0
  await context.route('https://lists.test/**', (route) => {
    if (!route.request().url().endsWith('/health')) return route.abort()
    asked++
    return route.fulfill({ headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,x-listhaven-token' }, json: { version: '0.1.0' } })
  })
  await openApp(page)
  await signIn(page)
  await page.reload()
  const hint = page.getByText('Your server runs an older version than the app.')
  await expect(hint).toBeVisible()
  await page.getByRole('button', { name: 'Later' }).click()
  await expect(hint).toBeHidden()
  const before = asked
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))
  await expect.poll(() => asked).toBeGreaterThan(before)
  await expect(hint).toBeHidden()
})

test('background sync without an account stops itself', async ({ context }) => {
  await serveApp(context)
  const sync = await openHosted(context, 'sync')
  await expect.poll(async () => (await calls(sync)).map(([name]) => name)).toEqual(['stop', 'schedule', 'done'])
})

test('widget: gets the lists and what is due, and a tick there reaches the app once', async ({ context, page }) => {
  await serveApp(context)
  await openApp(page)
  const today = new Date().toLocaleDateString('sv')
  const add = await openHosted(context, 'share', { dueDate: today })
  await add.getByRole('textbox', { name: 'Add task' }).fill('Water the plants')
  await add.getByRole('button', { name: 'Add', exact: true }).click()
  await expect.poll(() => calls(add)).toEqual([['syncSoon'], ['done']])

  type Row = { id: string; title: string; due: string; info: string }
  const shown = async (p: Page) => {
    await expect.poll(() => calls(p).then((c) => c.at(-1))).toEqual(['done'])
    return JSON.parse((await allCalls(p)).find(([name]) => name === 'showWidgets')![1]!) as { lists: { name: string; open: number; rows: Row[] }[]; due: Row[] }
  }
  const data = await shown(add)
  expect(data.lists).toMatchObject([{ name: 'Tasks', open: 1, rows: [{ title: 'Water the plants', due: today }] }])
  expect(data.due).toMatchObject([{ title: 'Water the plants', info: 'Tasks' }])

  expect(JSON.parse((await allCalls(add)).find(([name]) => name === 'showInCalendar')![1]!)).toEqual([{ id: data.due[0].id, title: 'Water the plants', list: 'Tasks', date: today }])

  // Make it repeat daily: the tick moves it on, and the same tick again (the page died before it could say so) does nothing.
  const { id } = data.due[0]
  await page.locator('[data-task-id]', { hasText: 'Water the plants' }).click()
  await page.getByRole('button', { name: /^Due date: / }).click()
  await page.getByRole('button', { name: 'Repeat' }).click()
  await page.getByLabel('Unit').selectOption('DAILY')
  await page.getByRole('dialog', { name: 'Repeat' }).getByRole('button', { name: 'Done' }).click()
  await page.getByRole('dialog', { name: 'Choose a date' }).getByRole('button', { name: 'Done' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  const first = await openHosted(context, 'widget', {}, { [id]: { done: true, due: today } })
  const moved = (await shown(first)).due[0].due
  expect(moved > today).toBe(true)
  const [toggled, scheduled, done] = await calls(first)
  expect([toggled, done]).toEqual([['widgetToggled', JSON.stringify([id])], ['done']])
  // "Done" in a notification takes the same way, so the reminders are planned anew: for the next date only.
  expect(scheduled[0]).toBe('schedule')
  for (const reminder of JSON.parse(scheduled[1]!)) expect(reminder).toMatchObject({ taskId: id, due: moved })
  const second = await openHosted(context, 'widget', {}, { [id]: { done: true, due: today } })
  expect((await shown(second)).due[0].due).toBe(moved)
})

test('background sync tells what the others did in a shared list, bundled, and only once', async ({ context, page }) => {
  await serveApp(context)
  await context.route('https://lists.test/**', (route) => route.abort())
  await openApp(page)
  const listId = (await page.locator('[data-list-id]').first().getAttribute('data-list-id'))!
  await signIn(page)
  await page.close()

  const hlc = `${String(Date.now()).padStart(15, '0')}:00000:pc`
  const task = (id: string, title: string, createdBy: string, more: Record<string, unknown> = {}) =>
    Object.entries({ listId, title, createdBy, ...more }).map(([field, value]) => ({ entity: 'tasks', id, field, value, hlc }))
  const list = (id: string, fields: Record<string, unknown>) => Object.entries(fields).map(([field, value]) => ({ entity: 'lists', id, field, value, hlc }))
  const changes = [
    ...list(listId, { memberCount: 2, shoppingAt: Date.now(), shoppingBy: 'anna' }),
    ...task('t1', 'Milk', 'anna'),
    ...task('t2', 'Eggs', 'anna'),
    ...task('t3', 'Bread', 'me'), // added by this user on another device
    ...task('t4', 'Soap', 'anna', { done: true }),
    ...task('t5', 'Bins', 'anna', { 'attrs.assignee': 'me' }),
    // Joined just now: what already stands in it is not news.
    ...list('new', { name: 'New', memberCount: 2 }),
    { entity: 'listMembers', id: 'new:me', field: 'role', value: 'editor', hlc },
    ...task('t6', 'Old', 'anna', { listId: 'new' }),
  ]
  await context.route('https://lists.test/**', (route) => {
    const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type,x-listhaven-token' }
    if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers })
    const url = route.request().url()
    if (url.includes('/push')) return route.fulfill({ headers, json: { results: JSON.parse(route.request().postData()!).changes.map(() => ({ status: 'accepted' })) } })
    if (url.includes('/members')) return route.fulfill({ headers, json: [{ userId: 'anna', handle: 'anna', displayName: 'Anna', role: 'owner' }] })
    return route.fulfill({ headers, json: { changes: url.includes('list=') ? [] : changes, cursor: 99, more: false } })
  })
  const told = async () => {
    const sync = await openHosted(context, 'sync')
    await expect.poll(async () => (await calls(sync)).at(-1)).toEqual(['done'])
    return (await calls(sync)).filter(([name]) => name === 'news').flatMap(([, json]) => JSON.parse(json!) as { listId: string; title: string; body: string }[])
  }
  const news = await told()
  expect(news.map((n) => n.body)).toEqual(['Anna is going shopping', 'Assigned to you: Bins', 'Anna added: Milk, Eggs'])
  expect(news[0]).toMatchObject({ listId, title: 'Tasks' })
  expect(await told()).toEqual([])
})

test('Back closes an open dropdown first, then its dialog', async ({ page, context }) => {
  await serveApp(context)
  await openApp(page)
  const back = () => page.evaluate(() => (window as unknown as { backButton: (e: object) => void }).backButton({ canGoBack: false }))
  await page.getByRole('button', { name: 'List menu' }).click()
  await page.getByRole('menuitem', { name: 'List settings' }).click()
  const type = page.getByRole('dialog').getByRole('combobox', { name: 'List type' })
  await type.click()
  await expect(page.locator('select:open')).toHaveCount(1)
  await back()
  await expect(page.locator('select:open')).toHaveCount(0)
  await expect(type).toBeVisible()
  await back()
  await expect(page.getByRole('dialog')).toHaveCount(0)
})

test('the app runs no scripts but its own', async ({ page, context }) => {
  await serveApp(context)
  await openApp(page)
  const blocked = await page.evaluate(
    () =>
      new Promise<string>((done) => {
        document.addEventListener('securitypolicyviolation', (e) => done(e.effectiveDirective))
        document.body.append(Object.assign(document.createElement('script'), { textContent: 'window.planted = true' }))
        setTimeout(() => done('nothing'), 2000)
      }),
  )
  expect(blocked).toBe('script-src-elem')
  expect(await page.evaluate(() => 'planted' in window)).toBe(false)
})
