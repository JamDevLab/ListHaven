// The account endpoints of the server (`/api/v1`), JSON in and out.
import type { TagColor } from '../lists/tags'

/** The circle that stands for a person: a colour with letters, or a small picture. */
export interface Avatar {
  color: TagColor
  /** Instead of the initials. */
  letters?: string | null
  /** `data:image/jpeg;base64,…`, instead of colour and letters. */
  image?: string | null
}

/** What a circle is drawn from. Without `avatar` the server is older than this. */
export interface Person {
  displayName: string
  avatar?: Avatar | null
}

export interface Me extends Person {
  id: string
  handle: string
  isAdmin: boolean
  /** Only on a server with an OpenID Connect provider. */
  oidc?: { linked: boolean; hasPassword: boolean }
  /** Only in the app: the device token of the new session (answer to `X-ListHaven-Token: 1`). */
  token?: string
}

/** A signed-in device. */
export interface Session {
  id: string
  /** User agent. */
  device: string | null
  /** Given by the user. */
  name?: string | null
  createdAt: number
  lastUsedAt: number
  current: boolean
}

export type AccountAction = 'lock' | 'unlock' | 'delete' | 'make-admin' | 'remove-admin'

/** What an admin sees about the server. */
export interface ServerOverview {
  version: string
  databaseBytes: number
  users: (Person & { handle: string; isAdmin: boolean; createdAt: number; lastSeenAt: number | null; devices: number; locked: boolean; mayManage: boolean })[]
  isMainAdmin: boolean
  /** Newest first; empty unless `isMainAdmin`. */
  backups: { name: string; createdAt: number; bytes: number }[]
  backupFailed: boolean
  /** 0: no automatic backups. */
  backupKeep: number
  backupHours: number
}

export type Role = 'owner' | 'editor' | 'viewer'

export interface Member extends Person {
  userId: string
  handle: string
  role: Role
}

export interface InviteLink {
  id: string
  role: 'editor' | 'viewer'
  registrationsLeft: number
  expiresAt: number
}

/** What a list invite link offers, shown before joining. */
export interface JoinInfo {
  listName: string
  role: 'editor' | 'viewer'
  expiresAt: number
  canRegister: boolean
}

/** No answer from a ListHaven server: network error, unexpected status, or not JSON (e.g. `vite preview` returns index.html). */
export class NoServer extends Error {}

/** A status the server uses on purpose (wrong password, taken handle, …). */
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

const EXPECTED_ERRORS = [401, 403, 404, 409, 422, 429]

const enc = encodeURIComponent

export function createAccountApi(send: typeof fetch = (...a) => fetch(...a)) {
  async function call<T>(method: string, path: string, body?: unknown): Promise<T> {
    let res: Response
    try {
      res = await send(`/api/v1${path}`, {
        method,
        credentials: 'same-origin',
        headers: body === undefined ? undefined : { 'content-type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
    } catch {
      throw new NoServer()
    }
    if (res.status === 204) return undefined as T
    if (!res.ok && !EXPECTED_ERRORS.includes(res.status)) throw new NoServer()
    let data: unknown
    try {
      data = await res.json()
    } catch {
      throw new NoServer()
    }
    if (!res.ok) throw new ApiError(res.status)
    return data as T
  }

  return {
    /** The server's version, for the app's "new version" note. */
    health: () => call<{ status: string; version: string }>('GET', '/health'),
    /** Whether the server still waits for its first account, and whether it allows use without one. */
    serverInfo: () => call<{ needed: boolean; requireLogin: boolean; openRegistration: boolean; oidc?: string | null }>('GET', '/auth/setup'),
    me: () => call<Me>('GET', '/me'),
    setup: (body: { code: string; handle: string; displayName: string; password: string }) => call<Me>('POST', '/auth/setup', body),
    login: (body: { handle: string; password: string }) => call<Me>('POST', '/auth/login', body),
    register: (body: { token: string; handle: string; displayName: string; password: string }) => call<Me>('POST', '/auth/register', body),
    /** The provider's address to open; `challenge` is the SHA-256 of the verifier that `oidcFinish` needs. */
    oidcStart: (body: { challenge: string; invite?: string }) => call<{ url: string }>('POST', '/auth/oidc/start', body),
    oidcLink: (body: { challenge: string; password: string }) => call<{ url: string }>('POST', '/me/oidc', body),
    oidcFinish: (body: { code: string; verifier: string }) => call<Me>('POST', '/auth/oidc/finish', body),
    oidcUnlink: (password: string) => call<void>('POST', '/me/oidc/unlink', { password }),
    logout: () => call<void>('POST', '/auth/logout'),
    /** Ends every other session of the account. */
    changePassword: (body: { currentPassword: string; newPassword: string }) => call<void>('POST', '/me/password', body),
    setAvatar: (avatar: Avatar) => call<void>('PUT', '/me/avatar', avatar),
    /** Of another account, for admins. */
    setAvatarOf: (handle: string, avatar: Avatar) => call<void>('PUT', `/admin/accounts/${enc(handle)}/avatar`, avatar),
    sessions: () => call<Session[]>('GET', '/me/sessions'),
    renameSession: (id: string, name: string) => call<void>('PATCH', `/me/sessions/${enc(id)}`, { name }),
    endSession: (id: string) => call<void>('DELETE', `/me/sessions/${enc(id)}`),
    /** Whether the server has a sign-in for the saved ntfy address; it never sends the secret back. */
    ntfySignIn: () => call<{ set: boolean }>('GET', '/me/ntfy-auth'),
    setNtfySignIn: (body: { token: string } | { user: string; password: string }) => call<void>('POST', '/me/ntfy-auth', body),
    removeNtfySignIn: () => call<void>('DELETE', '/me/ntfy-auth'),
    invite: (token: string) => call<{ expiresAt: number }>('GET', `/auth/invites/${encodeURIComponent(token)}`),
    createInvite: () => call<{ token: string; expiresAt: number }>('POST', '/admin/invites'),
    /** A link with which another account sets a new password; `password` is the admin's own. */
    createReset: (body: { handle: string; password: string }) => call<{ token: string; expiresAt: number }>('POST', '/admin/password-resets', body),
    resetInfo: (token: string) => call<{ handle: string; expiresAt: number }>('GET', `/auth/password-resets/${enc(token)}`),
    resetPassword: (body: { token: string; password: string }) => call<void>('POST', '/auth/password-reset', body),

    manageAccount: (action: AccountAction, body: { handle: string; password: string }) => call<void>('POST', `/admin/accounts/${action}`, body),
    backUpNow: () => call<void>('POST', '/admin/backups'),
    overview: () => call<ServerOverview>('GET', '/admin/overview'),

    // Sharing a list.
    members: (listId: string) => call<Member[]>('GET', `/lists/${enc(listId)}/members`),
    setRole: (listId: string, userId: string, role: Role) => call<Member>('PATCH', `/lists/${enc(listId)}/members/${enc(userId)}`, { role }),
    /** Removes a member, or leaves the list when `userId` is the caller. */
    removeMember: (listId: string, userId: string) => call<void>('DELETE', `/lists/${enc(listId)}/members/${enc(userId)}`),
    links: (listId: string) => call<InviteLink[]>('GET', `/lists/${enc(listId)}/invites`),
    createLink: (listId: string, body: { role: 'editor' | 'viewer'; registrations: number }) =>
      call<{ id: string; token: string; expiresAt: number }>('POST', `/lists/${enc(listId)}/invites`, body),
    revokeLink: (listId: string, linkId: string) => call<void>('DELETE', `/lists/${enc(listId)}/invites/${enc(linkId)}`),
    joinInfo: (token: string) => call<JoinInfo>('GET', `/list-invites/${enc(token)}`),
    join: (token: string) => call<{ listId: string; role: Role }>('POST', `/list-invites/${enc(token)}/accept`),
    joinWithNewAccount: (token: string, body: { handle: string; displayName: string; password: string }) =>
      call<Me>('POST', `/list-invites/${enc(token)}/register`, body),
  }
}

export type AccountApi = ReturnType<typeof createAccountApi>
