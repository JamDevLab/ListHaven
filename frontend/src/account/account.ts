// Account state and the decisions around signing in and out. Plain TS, so tests can drive it without the UI.
import type { ListHavenDB } from '../db/db'
import { untouched } from '../db/untouched'
import { t } from '../i18n/i18n'
import { ENTITIES } from '../sync/fields'
import type { SyncEngine } from '../sync/engine'
import { ApiError, NoServer, type AccountApi, type Avatar, type Me, type Member } from './api'

export type AccountState =
  | { kind: 'loading' }
  /** API unreachable or not ListHaven: the app works on its own, nothing else changes. */
  | { kind: 'noServer' }
  | { kind: 'setup' }
  | { kind: 'signedOut' }
  | { kind: 'signedIn'; me: Me }

/** Why a form submit failed; the UI shows a text for each. */
export type FormError = 'wrongPassword' | 'wrongCode' | 'rateLimited' | 'taken' | 'invalidInvite' | 'invalidInput' | 'network' | 'noSignUps' | 'locked' | 'notLinked' | 'linkTaken' | 'oidcFailed' | 'oidcDown'

export interface Question {
  title: string
  message: string
  confirmLabel: string
  danger?: boolean
}

export interface AccountDeps {
  db: ListHavenDB
  sync: SyncEngine
  api: AccountApi
  /** Yes/no question; the app passes `confirmDialog`. */
  confirm: (q: Question) => Promise<boolean>
  reload: () => void
  /** Leaves for the provider's sign-in page; in the Android app it opens in the browser. */
  open?: (url: string) => void
  /** Runs while the session still works, before it is ended (turns off Web Push in this browser). */
  beforeSignOut?: () => Promise<void>
  /** Creates the start list (only used for a new account without lists). */
  seed: () => Promise<void>
  onChange?: (state: AccountState) => void
}

/**
 * Whether the app must show only the sign-in page: the server requires an account and this device is not
 * signed in. A stored account keeps working while the server cannot be reached (offline use of its own data).
 */
export function mustSignIn(state: AccountState, requireLogin: boolean, hasAccount: boolean): boolean {
  if (!requireLogin || state.kind === 'signedIn') return false
  if (state.kind === 'setup' || state.kind === 'signedOut') return true
  return !hasAccount
}

const STATUS_ERRORS: Record<number, FormError> = { 401: 'wrongPassword', 403: 'wrongCode', 404: 'invalidInvite', 409: 'taken', 422: 'invalidInput', 429: 'rateLimited' }

export function createAccount({ db, sync, api, confirm, reload, open, beforeSignOut, seed, onChange }: AccountDeps) {
  let state: AccountState = { kind: 'loading' }
  let requireLogin = false
  let openRegistration = false
  let oidc: string | null = null
  let hasAccount = false
  const setState = (next: AccountState) => {
    state = next
    if (next.kind === 'signedIn') hasAccount = true
    onChange?.(next)
  }

  const storedId = async () => (await db.syncMeta.get('accountId'))?.value as string | undefined

  /** Removes all local data of the account but keeps the device `origin`. Call with the engine stopped, so nothing is recorded. */
  async function clearLocalData() {
    const tables = Object.keys(ENTITIES).map((name) => db.table(name))
    await db.transaction('rw', [...tables, db.photos, db.outbox, db.syncMeta], async () => {
      for (const table of [...tables, db.photos]) await table.clear()
      await db.outbox.clear()
      // The device's origin, the server's sign-in policy and (app) its address and this device's token are not account data.
      await db.syncMeta.where('key').noneOf(['origin', 'requireLogin', 'server', 'token']).delete()
    })
  }

  /** Cancelled a question after signing in: back to signed out, nothing on the device changes. */
  async function cancel() {
    await api.logout().catch(() => {})
    await db.syncMeta.delete('token')
    setState({ kind: 'signedOut' })
  }

  /**
   * A new account gets the start list once, after the first round showed it has none. Deleted lists count
   * (tombstones), so lists removed on purpose do not come back. Also runs on later starts, because the app
   * may have been closed between signing in and seeding.
   */
  async function seedIfNeverHadLists() {
    await sync.syncNow()
    if (sync.status === 'synced' && (await db.lists.count()) === 0) await seed()
  }

  /** Decides what happens to the data on this device (decisions 1-4 of the spec), then starts the engine. */
  async function afterSignIn(me: Me) {
    const stored = await storedId()
    if (stored === me.id) {
      // A running engine that got 401 has to be restarted; a healthy one is left alone.
      if (sync.status === null || sync.status === 'signedOut') await sync.start(me.id)
      setState({ kind: 'signedIn', me })
      return seedIfNeverHadLists()
    }
    if (stored) {
      const n = await db.outbox.count()
      const ok = await confirm({ title: t('account.otherTitle'), message: t('account.otherMessage', { n }), confirmLabel: t('account.otherConfirm'), danger: true })
      if (!ok) return cancel()
      sync.stop()
      await clearLocalData()
    }
    if (await untouched(db)) {
      // The account's own lists replace the start list.
      await clearLocalData()
      await sync.start(me.id)
      await seedIfNeverHadLists()
    } else {
      const lists = await db.lists.filter((l) => !l.deleted).count()
      const tasks = await db.tasks.filter((x) => !x.deleted).count()
      const ok = await confirm({ title: t('account.takeTitle'), message: t('account.takeMessage', { lists, tasks }), confirmLabel: t('account.takeConfirm') })
      if (!ok) return cancel()
      await sync.start(me.id) // recording must be on before enqueueAll, which records nothing without an account
      await db.recorder.enqueueAll()
      void sync.syncNow()
    }
    setState({ kind: 'signedIn', me })
  }

  const errorOf = (e: unknown, errors = STATUS_ERRORS): FormError => (e instanceof ApiError ? (errors[e.status] ?? 'network') : 'network')

  async function submit(call: () => Promise<Me>, errors = STATUS_ERRORS): Promise<FormError | null> {
    let me: Me
    try {
      me = await call()
    } catch (e) {
      return errorOf(e, errors)
    }
    if (me.token) {
      await db.syncMeta.put({ key: 'token', value: me.token })
      delete me.token
    }
    await afterSignIn(me)
    return null
  }

  /** Keeps a secret on this device, so that only it can use what the provider sends back, and opens the provider. */
  async function leave(start: (challenge: string) => Promise<{ url: string }>, back: string, link = false): Promise<FormError | null> {
    const hex = (bytes: Uint8Array) => Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
    const verifier = hex(crypto.getRandomValues(new Uint8Array(32)))
    const challenge = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))))
    try {
      const { url } = await start(challenge)
      await db.syncMeta.put({ key: 'oidc', value: { verifier, back, link } })
      open?.(url)
      return null
    } catch (e) {
      return errorOf(e, { ...STATUS_ERRORS, 403: 'wrongPassword', 409: 'oidcDown' })
    }
  }

  let resumed: Promise<string | undefined> | null = null
  /** Local part of the start: with a stored account the engine runs right away, also offline. Returns that account id. */
  const resume = () =>
    (resumed ??= (async () => {
      const id = await storedId()
      if (id) await sync.start(id)
      hasAccount = !!id
      // Last answer of the server, so an offline start knows it too.
      requireLogin = (await db.syncMeta.get('requireLogin'))?.value === true
      onChange?.(state)
      return id
    })())

  /** Asks the server who we are. Offline or no server only changes the state shown, never the data. */
  async function startUp() {
    const stored = await resume()
    let me: Me
    let info: Awaited<ReturnType<typeof api.serverInfo>> | null = null
    try {
      info = await api.serverInfo().catch((e) => {
        if (!stored) throw e
        return null // with an account, me() below decides between offline and signed out
      })
      if (info) openRegistration = info.openRegistration
      if (info) oidc = info.oidc ?? null
      if (info && info.requireLogin !== requireLogin) {
        requireLogin = info.requireLogin
        await db.syncMeta.put({ key: 'requireLogin', value: requireLogin })
      }
      if (!stored) return setState(info!.needed ? { kind: 'setup' } : { kind: 'signedOut' })
      me = await api.me()
    } catch (e) {
      if (!(stored && e instanceof ApiError && e.status === 401)) return setState({ kind: 'noServer' })
      // 401 keeps the local data: it belongs to the stored account. A server with a new database knows no account at all.
      return setState(info?.needed ? { kind: 'setup' } : { kind: 'signedOut' })
    }
    await afterSignIn(me)
  }

  return {
    get state() {
      return state
    },
    /** The server does not allow use without an account (LISTHAVEN_REQUIRE_LOGIN). */
    get requireLogin() {
      return requireLogin
    },
    /** An account is stored on this device (signed in now or before). */
    get hasAccount() {
      return hasAccount
    },
    /** The server lets list invite links create accounts (LISTHAVEN_OPEN_REGISTRATION); as of the last start. */
    get openRegistration() {
      return openRegistration
    },
    /** The sharing endpoints, for the members section. */
    api,
    resume,
    startUp,
    setup: (body: { code: string; handle: string; displayName: string; password: string }) => submit(() => api.setup(body)),
    login: (body: { handle: string; password: string }) => submit(() => api.login(body), { ...STATUS_ERRORS, 403: 'locked' }),
    register: (body: { token: string; handle: string; displayName: string; password: string }) => submit(() => api.register(body)),
    /** Name of the server's OpenID Connect provider, if it has one; as of the last start. */
    get oidc() {
      return oidc
    },
    /** `back`: the address in the app to return to. */
    oidcSignIn: (back: string, invite?: string) => leave((challenge) => api.oidcStart({ challenge, invite }), back),
    oidcLink: (back: string, password: string) => leave((challenge) => api.oidcLink({ challenge, password }), back, true),
    /** Back from the provider with a one-time code. */
    async oidcFinish(code: string): Promise<{ error: FormError } | { back: string }> {
      const begun = (await db.syncMeta.get('oidc'))?.value as { verifier: string; back: string; link: boolean } | undefined
      await db.syncMeta.delete('oidc')
      if (!begun || code === 'failed') return { error: 'oidcFailed' }
      const send = () => api.oidcFinish({ code, verifier: begun.verifier })
      const errors: Record<number, FormError> = { 401: 'oidcFailed', 403: 'locked', 404: 'oidcFailed', 409: 'notLinked', 422: 'oidcFailed', 429: 'rateLimited' }
      const error = await submit(send, begun.link ? { ...errors, 403: 'oidcFailed', 409: 'linkTaken' } : errors)
      return error ? { error } : { back: begun.back }
    },
    async oidcUnlink(password: string): Promise<FormError | null> {
      try {
        await api.oidcUnlink(password)
        if (state.kind === 'signedIn') setState({ kind: 'signedIn', me: await api.me() })
        return null
      } catch (e) {
        return errorOf(e, { ...STATUS_ERRORS, 403: 'wrongPassword' })
      }
    },
    async signOut() {
      await sync.syncNow()
      const n = await db.outbox.count()
      if (n && !(await confirm({ title: t('account.signOutTitle'), message: t('account.signOutMessage', { n }), confirmLabel: t('account.signOut'), danger: true }))) return
      await beforeSignOut?.().catch(() => {})
      await api.logout().catch(() => {}) // the local data goes either way
      sync.stop()
      await clearLocalData()
      await db.syncMeta.delete('token')
      reload()
    },
    /** App only: the server's address (already checked with `validServerAddress`); asks it again who we are. */
    async setServer(address: string) {
      const old = (await db.syncMeta.get('server'))?.value as string | undefined
      // The sign-in belongs to the old server: a mistyped address must not get it.
      if (old && new URL(old).origin !== new URL(address).origin) await db.syncMeta.delete('token')
      await db.syncMeta.put({ key: 'server', value: address })
      setState({ kind: 'loading' })
      await startUp()
    },
    async setAvatar(avatar: Avatar) {
      await api.setAvatar(avatar)
      if (state.kind === 'signedIn') setState({ kind: 'signedIn', me: { ...state.me, avatar } })
    },
    /** `null` when the invite is unknown, used, expired or the server is not reachable. */
    inviteInfo: (token: string) => api.invite(token).catch(() => null),
    createInvite: () => api.createInvite(),

    /** `null` when the list link is unknown, revoked, expired or the server is not reachable. */
    joinInfo: (token: string) => api.joinInfo(token).catch(() => null),
    /** Joins the list of a link (signed in) and loads it. The list id, or `null` when the link is not valid (any more). */
    async join(token: string): Promise<string | null> {
      const joined = await api.join(token).catch(() => null)
      if (joined) await sync.syncNow()
      return joined?.listId ?? null
    },
    /** Creates an account through a list link; the link's list comes with the first sync. */
    joinWithNewAccount: (token: string, body: { handle: string; displayName: string; password: string }) =>
      submit(() => api.joinWithNewAccount(token, body), { ...STATUS_ERRORS, 403: 'noSignUps' }),
    /**
     * Members of a shared list, from the server; the answer is kept on the device (`members:<listId>`) so names
     * still show offline. `null` when the server cannot answer and nothing is kept.
     */
    async members(listId: string): Promise<Member[] | null> {
      const key = `members:${listId}`
      try {
        const members = await api.members(listId)
        await db.syncMeta.put({ key, value: members })
        return members
      } catch {
        return ((await db.syncMeta.get(key))?.value as Member[] | undefined) ?? null
      }
    },
  }
}

export type Account = ReturnType<typeof createAccount>
