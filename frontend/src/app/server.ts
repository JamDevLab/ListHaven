// Where the API lives. The web app uses its own origin; the Android app (Capacitor serves it from
// https://localhost) talks to the server address the user entered, signed in with a device token.

/** The Android app's own origin (Capacitor's default). */
export const APP_ORIGIN = 'https://localhost'
export const isApp = (): boolean => location.origin === APP_ORIGIN

export interface ServerAccess {
  /** Set in the app only. */
  server?: string
  token?: string
}

/** A fetch for the account API and the sync engine: in the app it prefixes the server and adds the token. */
export function serverFetch(access: () => Promise<ServerAccess>, send: typeof fetch = (...a) => fetch(...a)): typeof fetch {
  return async (input, init) => {
    const { server, token } = await access()
    if (!server || typeof input !== 'string' || !input.startsWith('/api/')) return send(input, init)
    const headers = new Headers(init?.headers)
    headers.set('X-ListHaven-Token', '1')
    if (token) headers.set('Authorization', `Bearer ${token}`)
    return send(server.replace(/\/+$/, '') + input, { ...init, headers })
  }
}

/** "lists.example.org" → "https://lists.example.org"; null for anything that is not an https address (Android blocks http). */
export function validServerAddress(raw: string): string | null {
  const text = raw.trim()
  let url: URL
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`)
  } catch {
    return null
  }
  if (url.protocol !== 'https:' || (!url.hostname.includes('.') && url.hostname !== 'localhost')) return null
  return (url.origin + url.pathname).replace(/\/+$/, '')
}
