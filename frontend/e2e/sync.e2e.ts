import { readFileSync } from 'node:fs'
import { createServer } from 'node:http'
import { expect, test, type Page } from '@playwright/test'
import { cameraPhoto, drag } from './helpers.js'

// Two browsers edit offline, reconnect and end up identical; local data from before
// the account appears in it. Runs against the real backend that playwright.config.ts starts.

// The second test uses the account the first one created.
test.describe.configure({ mode: 'serial' })

const PASSWORD = 'correct horse battery'
const setupCode = () => /setup code: (\S+)/.exec(readFileSync('../.tools/e2e-server/server.log', 'utf8'))![1]

async function addTask(page: Page, title: string) {
  await page.getByRole('button', { name: 'Add task' }).first().click()
  const input = page.getByRole('dialog').getByRole('textbox', { name: 'Add task' })
  await input.fill(title)
  await input.press('Enter')
  await expect(page.getByRole('button', { name: new RegExp(`^${title}`) })).toBeVisible()
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
}

async function rename(page: Page, from: string, to: string) {
  await page.getByRole('button', { name: new RegExp(`^${from}`) }).click()
  await page.getByRole('textbox', { name: 'Title' }).fill(to)
  await page.getByRole('textbox', { name: 'Title' }).press('Enter')
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('button', { name: new RegExp(`^${to}`) })).toBeVisible()
}

/** A reload starts a sync round; wait until it has pushed and pulled everything. */
async function syncByReload(page: Page) {
  await page.reload()
  await expect(page.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })
}

const taskTitles = (page: Page) => page.locator('main [data-task-id] .ttl').allTextContents()

test('two browsers edit offline, reconnect and end up identical', async ({ browser }) => {
  test.setTimeout(90_000)
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()

  // Browser A worked without an account first; setting up the server takes its tasks into the account.
  await a.goto('/')
  await addTask(a, 'From before the account')
  await a.goto('/#/settings/account')
  await a.getByLabel('Setup code').fill(setupCode())
  await a.getByLabel('Name', { exact: true }).fill('alex')
  await a.getByLabel('Display name').fill('Alex')
  await a.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await a.getByRole('button', { name: 'Create account' }).click()
  await a.getByRole('dialog').getByRole('button', { name: 'Take over' }).click()
  await expect(a.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })

  // Browser B signs in to the same account and gets A's lists instead of its own empty start list.
  await b.goto('/#/settings/account')
  await b.getByLabel('Name', { exact: true }).fill('alex')
  await b.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await expect(b.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'password')
  await b.getByRole('button', { name: 'Show password' }).click()
  await expect(b.getByLabel('Password', { exact: true })).toHaveAttribute('type', 'text')
  await expect(b.getByLabel('Password', { exact: true })).toHaveValue(PASSWORD)
  await b.getByRole('button', { name: 'Sign in' }).click()
  await expect(b.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })
  await b.goto('/')
  await expect(b.getByRole('button', { name: /^From before the account/ })).toBeVisible()
  await expect(b.locator('aside [data-list-id]')).toHaveCount(1)

  // Both go offline and change the same task, plus one new task each.
  await a.goto('/')
  await a.context().setOffline(true)
  await b.context().setOffline(true)
  await rename(a, 'From before the account', 'Renamed on A')
  await addTask(a, 'Only on A')
  await rename(b, 'From before the account', 'Renamed on B') // later, so B's title wins
  await addTask(b, 'Only on B')

  await a.context().setOffline(false)
  await b.context().setOffline(false)
  await syncByReload(a) // pushes A
  await syncByReload(b) // pushes B, pulls A
  await syncByReload(a) // pulls B

  const expected = ['Only on B', 'Only on A', 'Renamed on B']
  await expect.poll(async () => (await taskTitles(a)).sort()).toEqual([...expected].sort())
  expect(await taskTitles(b)).toEqual(await taskTitles(a))

  // Live sync: a new task on A shows on B without a reload, target ~1 s (2 s so a loaded machine stays green).
  await addTask(a, 'Live from A')
  const start = Date.now()
  await expect(b.getByRole('button', { name: /^Live from A/ })).toBeVisible({ timeout: 2_000 })
  console.log(`live sync: ${Date.now() - start} ms`)
})

test('an invite link creates a second account; signing out leaves the device in local mode', async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage()
  await admin.goto('/#/settings/account')
  await admin.getByLabel('Name', { exact: true }).fill('alex')
  await admin.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await admin.getByRole('button', { name: 'Sign in' }).click()
  await expect(admin.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await admin.goto('/#/settings/server')
  await admin.getByRole('button', { name: 'Create invite link' }).click()
  const link = await admin.getByRole('textbox', { name: 'Invite link' }).inputValue()

  const guest = await (await browser.newContext()).newPage()
  await guest.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  await guest.getByLabel('Name', { exact: true }).fill('mia')
  await guest.getByLabel('Display name').fill('Mia')
  await guest.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await guest.getByRole('button', { name: 'Create account' }).click()
  await expect(guest.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })
  // Mia's own account: start lists, none of Alex' tasks.
  await guest.goto('/')
  await expect(guest.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect(guest.locator('main [data-task-id]')).toHaveCount(0)

  // The invite is used up.
  const third = await (await browser.newContext()).newPage()
  await third.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  await expect(third.getByText('This invite link is invalid, used or expired.')).toBeVisible()

  // Signing out removes the account's data from the device.
  await admin.goto('/')
  await expect(admin.getByRole('button', { name: /^Renamed on B/ })).toBeVisible()
  await admin.goto('/#/settings/account')
  await admin.getByRole('button', { name: 'Sign out', exact: true }).click()
  await expect(admin.getByRole('button', { name: 'Sign in' })).toBeVisible({ timeout: 10_000 })
  await admin.goto('/')
  await expect(admin.getByRole('heading', { name: 'Tasks' })).toBeVisible()
  await expect(admin.locator('main [data-task-id]')).toHaveCount(0)
  await expect(admin.getByRole('button', { name: /^Synced|^Syncing|^Offline/ })).toHaveCount(0)
})

async function signIn(page: Page, name: string) {
  await page.goto('/#/settings/account')
  await page.getByLabel('Name', { exact: true }).fill(name)
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })
  // The sync starts a moment before the sign-in form, which has a "Name" field too, goes away.
  await expect(page.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
}

test('a list invite link lets a second account join; a viewer cannot edit; changes show live', async ({ browser }) => {
  const owner = await (await browser.newContext()).newPage()
  await signIn(owner, 'alex')
  await owner.goto('/')
  await expect(owner.getByRole('button', { name: /^Renamed on B/ })).toBeVisible()
  await owner.getByRole('button', { name: 'List menu' }).click()
  await owner.getByRole('menuitem', { name: 'List settings' }).click()
  await owner.getByRole('button', { name: /^Members/ }).click()
  const dialog = owner.getByRole('dialog', { name: 'Members' })
  const closeAll = async () => {
    await dialog.getByRole('button', { name: 'Close' }).click()
    await owner.getByRole('dialog', { name: 'List settings' }).getByRole('button', { name: 'Close' }).click()
  }
  await dialog.getByRole('combobox', { name: 'Role', exact: true }).selectOption({ label: 'Viewer' })
  await dialog.getByRole('button', { name: 'Create link' }).click()
  const link = await dialog.getByRole('textbox', { name: 'Invite link' }).inputValue()

  const mia = await (await browser.newContext()).newPage()
  await signIn(mia, 'mia')
  await mia.goto(link.replace(/^https?:\/\/[^/]+/, ''))
  await expect(mia.getByText(/You are invited to the list/)).toBeVisible()
  await mia.getByRole('button', { name: 'Join list' }).click()
  await expect(mia.getByRole('button', { name: /^Renamed on B/ })).toBeVisible({ timeout: 10_000 })
  await expect(mia.getByText('View only')).toBeVisible()
  await expect(mia.getByRole('button', { name: 'Add task' })).toHaveCount(0)

  // The member list loads when the dialog opens, so reopen it to see Mia.
  await closeAll()
  await owner.getByRole('button', { name: 'List menu' }).click()
  await owner.getByRole('menuitem', { name: 'List settings' }).click()
  await owner.getByRole('button', { name: /^Members/ }).click()
  // The owner promotes Mia; her app notices through the live sync, without a reload.
  await dialog.getByLabel('Role of Mia').selectOption({ label: 'Editor' })
  await expect(mia.getByRole('button', { name: 'Add task' }).first()).toBeVisible({ timeout: 5_000 })
  await closeAll()
  await addTask(mia, 'Added by Mia')
  await expect(owner.getByRole('button', { name: /^Added by Mia/ })).toBeVisible({ timeout: 2_000 })
  await expect(owner.locator('aside [data-list-id]').getByTitle('Shared list')).toBeVisible()

  // Developer view: Mia may edit the list, but only the admin changes the JSON.
  for (const [page, isAdmin] of [[mia, false], [owner, true]] as const) {
    await page.goto('/#/settings/about')
    await page.getByRole('button', { name: /^\d+\.\d+/ }).click({ clickCount: 7 })
    await page.goto('/')
    await page.getByRole('button', { name: /^Added by Mia/ }).click()
    await page.getByRole('button', { name: 'Task as JSON' }).click()
    const json = page.getByRole('dialog', { name: 'Task as JSON' })
    await expect(json.getByRole('button', { name: 'Save' })).toHaveCount(isAdmin ? 1 : 0)
    await expect(json.getByText('Only the admin can change data here')).toHaveCount(isAdmin ? 0 : 1)
  }

  // "I'm going shopping" shows in the other browser, and each member can turn the messages of a list off.
  await owner.goto('/')
  await mia.goto('/')
  const typeOf = async (type: string) => {
    await owner.getByRole('button', { name: 'List menu' }).click()
    await owner.getByRole('menuitem', { name: 'List settings' }).click()
    await owner.getByRole('dialog').getByRole('combobox', { name: 'List type' }).selectOption(type)
    await owner.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  }
  await typeOf('shopping')
  await mia.getByRole('button', { name: 'List menu' }).click()
  await mia.getByRole('menuitem', { name: "I'm going shopping" }).click()
  await expect(owner.getByText('Mia is shopping')).toBeVisible({ timeout: 5_000 })
  await mia.getByRole('button', { name: 'Undo' }).click()
  await expect(owner.getByText('Mia is shopping')).toHaveCount(0, { timeout: 5_000 })
  await typeOf('todo')

  // Assigning: Mia's circle in the row, Today without her tasks, and the filter for one's own.
  const row = owner.locator('main .row', { hasText: 'Added by Mia' })
  await owner.getByRole('button', { name: /^Added by Mia/ }).click()
  const details = owner.getByRole('dialog')
  await details.getByRole('button', { name: 'Add date/time' }).click()
  await owner.getByRole('dialog', { name: 'Choose a date' }).getByRole('button', { name: 'Done' }).click()
  await details.getByRole('button', { name: 'Assign to someone' }).click()
  await owner.getByRole('dialog', { name: 'Assigned to' }).getByRole('button', { name: 'Mia' }).click()
  await expect(details.getByRole('button', { name: 'Assigned to: Mia' })).toBeVisible()
  await details.getByRole('button', { name: 'Close' }).click()
  await expect(row.getByRole('button', { name: 'Assigned to Mia' })).toHaveText('M')
  await owner.goto('/#/today')
  await expect(owner.getByText('Nothing is due today.')).toBeVisible()
  await owner.goto('/')
  await owner.getByRole('button', { name: 'Only my tasks' }).click()
  await expect(owner.getByText('Nothing here is assigned to you.')).toBeVisible()
  await addTask(owner, 'Mine while filtered')
  await expect(owner.locator('main [data-task-id]')).toHaveCount(1)
  await owner.getByRole('button', { name: 'Only my tasks' }).click()
  await row.getByRole('button', { name: 'Assigned to Mia' }).click()
  await owner.getByRole('dialog', { name: 'Assigned to' }).getByRole('button', { name: 'Alex' }).click()
  await owner.goto('/#/today')
  await expect(owner.getByRole('button', { name: /^Added by Mia/ })).toBeVisible()

  // The circle: Alex changes the own one, and as admin the one of Mia.
  await owner.goto('/#/settings/account')
  await owner.getByRole('button', { name: 'Change profile picture' }).click()
  const circle = owner.getByRole('dialog', { name: 'Profile picture' })
  await circle.getByRole('button', { name: 'Green' }).click()
  await circle.getByLabel('Letters or emoji').fill('🦊x')
  await circle.getByRole('button', { name: 'Save' }).click()
  await expect(circle).toHaveCount(0)
  await expect(owner.locator('.me [data-color=green]')).toHaveText('🦊x')
  await owner.goto('/#/settings/server')
  await owner.getByLabel('Manage Mia').click()
  await owner.getByRole('button', { name: 'Change profile picture' }).click()
  const png = await owner.evaluate(() => {
    const canvas = Object.assign(document.createElement('canvas'), { width: 900, height: 600 })
    canvas.getContext('2d')!.fillRect(0, 0, 900, 600)
    return canvas.toDataURL('image/png').split(',')[1]
  })
  await circle.locator('input[type=file]').setInputFiles({ name: 'mia.png', mimeType: 'image/png', buffer: Buffer.from(png, 'base64') })
  await circle.getByRole('button', { name: 'Save' }).click()
  await expect(owner.locator('li', { hasText: 'Mia' }).locator('img')).toHaveJSProperty('naturalWidth', 96)
  await owner.goto('/')
  await expect(row.getByRole('button', { name: 'Assigned to Alex' })).toHaveText('🦊x')
  await row.getByRole('button', { name: 'Assigned to Alex' }).click()
  await expect(owner.getByRole('dialog', { name: 'Assigned to' }).getByRole('button', { name: 'Mia' }).locator('img')).toBeVisible()
  await owner.keyboard.press('Escape')

  await mia.getByRole('button', { name: 'List menu' }).click()
  await mia.getByRole('menuitem', { name: 'List settings' }).click()
  await mia.getByRole('checkbox', { name: /^Messages about this list/ }).uncheck()
  await mia.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await syncByReload(mia)
  await mia.getByRole('button', { name: 'List menu' }).click()
  await mia.getByRole('menuitem', { name: 'List settings' }).click()
  await expect(mia.getByRole('checkbox', { name: /^Messages about this list/ })).not.toBeChecked()
})

test('an API token is shown once and can be revoked', async ({ page }) => {
  await signIn(page, 'alex')
  await page.goto('/#/settings/connections')
  await page.getByLabel('Name', { exact: true }).fill('Home Assistant')
  await page.getByLabel('Read only').check()
  await page.getByRole('button', { name: 'Create token' }).click()
  const token = await page.getByRole('textbox', { name: /Your new token/ }).inputValue()
  expect(token).toMatch(/^lh_/)
  await expect(page.getByText(/Read only · created/)).toBeVisible()

  await page.getByRole('button', { name: 'Revoke token Home Assistant' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Revoke' }).click()
  await expect(page.getByRole('button', { name: 'Revoke token Home Assistant' })).toHaveCount(0)
})

test('pulling a list down on a phone syncs at once, and says so when that fails', async ({ browser }) => {
  const context = await browser.newContext({ hasTouch: true, isMobile: true, viewport: { width: 390, height: 800 } })
  const page = await context.newPage()
  await page.goto('/#/settings/account')
  await page.getByLabel('Name', { exact: true }).fill('alex')
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await expect(page.locator('aside .sync')).toHaveAttribute('aria-label', 'Synced', { timeout: 10_000 })
  await page.goto('/#/today')
  await expect(page.locator('main .mark')).toBeAttached()

  const pulled = page.waitForRequest(/sync\/pull/, { timeout: 5000 }) // the regular round comes every 30 s
  await drag(page, [200, 250], [200, 450])
  await pulled
  await expect(page.locator('main .mark')).toHaveClass(/idle/)

  await context.setOffline(true)
  await drag(page, [200, 250], [200, 450])
  await expect(page.locator('main .mark')).toHaveText('Offline, will retry')
})

test('a device can be renamed, and a protected ntfy topic gets a sign-in that is not shown again', async ({ page }) => {
  await signIn(page, 'alex')
  await page.getByRole('listitem').filter({ hasText: 'This device' }).getByRole('button', { name: /^Rename/ }).click()
  await page.getByRole('dialog').getByLabel('Name', { exact: true }).fill('Work laptop')
  await page.getByRole('dialog').getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('listitem').filter({ hasText: 'This device' })).toContainText('Work laptop')

  await page.goto('/#/settings/reminders')
  await page.getByLabel('ntfy topic address').fill('https://ntfy.example.org/private')
  await page.getByRole('button', { name: 'Save', exact: true }).first().click()
  await page.getByText('Sign-in for a protected topic').click()
  await page.getByPlaceholder('tk_…').fill('tk_secret')
  await page.getByRole('button', { name: 'Save sign-in' }).click()
  await expect(page.getByText('Sign-in is saved')).toBeVisible()
  await expect(page.getByPlaceholder('tk_…')).toHaveValue('')
  await page.getByRole('button', { name: 'Remove sign-in' }).click()
  await expect(page.getByText('Sign-in for a protected topic')).toBeVisible()
  await page.getByLabel('ntfy topic address').fill('')
  await page.getByRole('button', { name: 'Save', exact: true }).first().click()
})

test('an admin sees the accounts and downloads a backup of the server; others do not see the page', async ({ browser }) => {
  const admin = await (await browser.newContext()).newPage()
  await signIn(admin, 'alex')
  await admin.goto('/#/settings')
  await admin.getByRole('button', { name: /^Server/ }).click()
  await expect(admin.getByRole('listitem').filter({ hasText: '(mia)' })).toBeVisible()
  await admin.getByRole('button', { name: 'Back up now' }).click()
  await expect(admin.getByText('The backup is on the server.')).toBeVisible()
  await admin.getByLabel('Your password').fill('wrong one')
  await admin.getByRole('button', { name: 'Download backup' }).click()
  await expect(admin.getByText('The current password is wrong.')).toBeVisible()
  await admin.getByLabel('Which state').selectOption({ index: 1 })
  await admin.getByLabel('Your password').fill(PASSWORD)
  const [file] = await Promise.all([admin.waitForEvent('download'), admin.getByRole('button', { name: 'Download backup' }).click()])
  expect(file.suggestedFilename()).toMatch(/^listhaven-\d{8}-\d{6}\.db$/)
  expect(readFileSync(await file.path()).subarray(0, 15).toString()).toBe('SQLite format 3')

  const guest = await (await browser.newContext()).newPage()
  await signIn(guest, 'mia')
  await guest.goto('/#/settings/server')
  await expect(guest.getByRole('button', { name: /^General/ })).toBeVisible()
  await expect(guest.getByRole('button', { name: /^Server/ })).toHaveCount(0)

  // A forgotten password: the admin makes a link, the person sets a new one with it.
  const mia = admin.getByRole('listitem').filter({ hasText: /\(mia\b/ })
  await mia.locator('summary').click()
  await mia.getByRole('button', { name: 'Reset password' }).click()
  await admin.getByRole('dialog').getByLabel('Your password').fill(PASSWORD)
  await admin.getByRole('dialog').getByRole('button', { name: 'Create link' }).click()
  const link = await admin.getByRole('textbox', { name: /^Link for/ }).inputValue()
  const fresh = await (await browser.newContext()).newPage()
  await fresh.goto(link)
  const name = await fresh.getByLabel('Name', { exact: true }).inputValue()
  await fresh.getByLabel('New password').fill('a brand new one')
  await fresh.getByRole('button', { name: 'Save password' }).click()
  await expect(fresh.getByText('The new password is saved.')).toBeVisible()
  await fresh.getByRole('button', { name: 'Sign in' }).click()
  await fresh.getByLabel('Name', { exact: true }).fill(name)
  await fresh.getByLabel('Password', { exact: true }).fill('a brand new one')
  await fresh.getByRole('button', { name: 'Sign in' }).click()
  await expect(fresh.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await fresh.goto(link)
  await expect(fresh.getByText('This link is invalid')).toBeVisible()

  // Locking shuts that device out, and unlocking lets the person in again.
  const act = async (button: string) => {
    await mia.getByRole('button', { name: button, exact: true }).click()
    await admin.getByRole('dialog').getByLabel('Your password').fill(PASSWORD)
    await admin.getByRole('dialog').getByRole('button', { name: button, exact: true }).click()
  }
  const login = async () => {
    const page = await (await browser.newContext()).newPage()
    await page.goto('/#/settings/account')
    await page.getByLabel('Name', { exact: true }).fill('mia')
    await page.getByLabel('Password', { exact: true }).fill('a brand new one')
    await page.getByRole('button', { name: 'Sign in' }).click()
    return page
  }
  await act('Lock')
  await expect(mia.getByText('locked', { exact: true })).toBeVisible()
  await expect((await login()).getByText('This account is locked.')).toBeVisible()
  await act('Unlock')
  await expect(mia.getByText('locked', { exact: true })).toHaveCount(0)
  await expect((await login()).getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()
  await act('Make admin')
  await expect(mia.getByText('(mia · admin)')).toBeVisible()
  await act('Remove admin rights')
  await act('Delete')
  await expect(mia).toHaveCount(0)
  await expect((await login()).getByText('Wrong name or password.')).toBeVisible()
})

test('a photo reaches another device: preview at once, large photo when opened', async ({ browser }) => {
  const signIn = async () => {
    const page = await (await browser.newContext()).newPage()
    await page.goto('/#/settings/account')
    await page.getByLabel('Name', { exact: true }).fill('alex')
    await page.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByRole('button', { name: 'Synced' })).toBeVisible({ timeout: 10_000 })
    await page.goto('/')
    return page
  }
  const a = await signIn()
  await addTask(a, 'With a photo')
  await a.getByRole('button', { name: /^With a photo/ }).click()
  // A sync round that was already running is refused (409): it has not sent the task's photo field yet. The next one uploads.
  const uploaded = a.waitForResponse((r) => r.url().includes('/photos/') && r.request().method() === 'POST' && r.status() === 204)
  await a.getByRole('dialog').locator('input[type=file]').setInputFiles(await cameraPhoto(a))
  await uploaded

  const b = await signIn()
  const open = b.getByRole('button', { name: 'Open the photo of "With a photo"' })
  await expect(open).toBeVisible()
  const view = b.getByRole('dialog', { name: 'With a photo' })
  await b.context().setOffline(true)
  await open.click()
  await expect(view.getByRole('status')).toContainText('Only the preview is here')
  await view.getByRole('button', { name: 'Close' }).click()
  await b.context().setOffline(false)
  await open.click()
  await expect(view.getByRole('img', { name: 'Photo' })).toHaveAttribute('src', /^blob:/)
  await view.getByRole('button', { name: 'Close' }).click()

  await b.goto('/#/settings/data')
  const clear = b.getByRole('button', { name: 'Clear cache' })
  await expect(clear).toBeEnabled()
  await clear.click()
  await expect(clear).toBeDisabled()
})

test('an account linked with a sign-in provider needs no password; an unlinked person does not get in', async ({ browser }) => {
  // A provider that asks nothing: everyone who comes along is `person`.
  let person = 'p1'
  let nonce = ''
  const issuer = 'http://127.0.0.1:4174'
  const provider = createServer((req, res) => {
    const url = new URL(req.url!, issuer)
    const json = (body: unknown) => res.setHeader('content-type', 'application/json').end(JSON.stringify(body))
    if (url.pathname.startsWith('/.well-known')) return json({ issuer, authorization_endpoint: `${issuer}/auth`, token_endpoint: `${issuer}/token` })
    if (url.pathname === '/token') {
      const claims = { iss: issuer, aud: 'lists', sub: person, nonce, exp: Date.now() / 1000 + 60, preferred_username: 'x' }
      return json({ id_token: `e30.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.` })
    }
    nonce = url.searchParams.get('nonce')!
    res.writeHead(302, { location: `${url.searchParams.get('redirect_uri')}?code=c&state=${url.searchParams.get('state')}` }).end()
  })
  await new Promise<void>((done) => provider.listen(4174, '127.0.0.1', done))
  try {
    const a = await (await browser.newContext()).newPage()
    await a.goto('/#/settings/account')
    await a.getByLabel('Name', { exact: true }).fill('alex')
    await a.getByLabel('Password', { exact: true }).fill(PASSWORD)
    await a.getByRole('button', { name: 'Sign in' }).click()
    await a.getByRole('button', { name: 'Link', exact: true }).click()
    await a.getByRole('dialog').getByLabel('Current password').fill(PASSWORD)
    await a.getByRole('dialog').getByRole('button', { name: 'Link', exact: true }).click()
    await expect(a.getByText('Linked: you can also sign in to this account with TestID.')).toBeVisible()

    const b = await (await browser.newContext()).newPage()
    await b.goto('/#/settings/account')
    await b.getByRole('button', { name: 'Continue with TestID' }).click()
    await expect(b.getByRole('button', { name: 'Sign out', exact: true })).toBeVisible()

    person = 'p2'
    const c = await (await browser.newContext()).newPage()
    await c.goto('/#/settings/account')
    await c.getByRole('button', { name: 'Continue with TestID' }).click()
    await expect(c.getByRole('alert')).toContainText('No account here is linked with this sign-in.')

    await a.getByRole('button', { name: 'Remove link' }).click()
    await a.getByRole('dialog').getByLabel('Current password').fill(PASSWORD)
    await a.getByRole('dialog').getByRole('button', { name: 'Remove link' }).click()
    await expect(a.getByRole('button', { name: 'Link', exact: true })).toBeVisible()
  } finally {
    provider.closeAllConnections()
    provider.close()
  }
})

test('changing the password signs out the other device', async ({ browser }) => {
  const a = await (await browser.newContext()).newPage()
  const b = await (await browser.newContext()).newPage()
  await signIn(b, 'alex')
  await signIn(a, 'alex')
  await expect(a.getByText('This device', { exact: true })).toBeVisible()
  await a.getByLabel('Current password').fill('wrong one')
  await a.getByLabel('New password').fill('another good one')
  await a.getByRole('button', { name: 'Change password' }).click()
  await expect(a.getByText('The current password is wrong.')).toBeVisible()
  await a.getByLabel('Current password').fill(PASSWORD)
  await a.getByRole('button', { name: 'Change password' }).click()
  await expect(a.getByText('Password changed.')).toBeVisible()
  await expect(a.getByRole('button', { name: /^Sign out .+/ })).toHaveCount(0)
  await b.reload()
  await expect(b.getByRole('button', { name: 'Signed out, sync paused' })).toBeVisible({ timeout: 10_000 })
})
