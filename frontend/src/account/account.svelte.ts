// The app's account: real database, engine, server and dialogs, with the state readable from components.
import { confirmDialog } from '../app/ask.svelte'
import { apiFetch, db, seed, sync } from '../app/app.svelte'
import { disablePush, pushSupported, renewPush } from '../app/webpush'
import { createAccount, mustSignIn, type AccountState } from './account'
import { createAccountApi } from './api'

const view = $state<{ current: AccountState; gated: boolean }>({ current: { kind: 'loading' }, gated: false })

export const account = createAccount({
  db,
  sync,
  api: createAccountApi(apiFetch),
  confirm: confirmDialog,
  reload: () => location.reload(),
  open: (url) => location.assign(url), // Capacitor hands addresses of other servers to the browser
  beforeSignOut: async () => {
    if (pushSupported()) await disablePush()
  },
  seed,
  onChange: (state) => {
    view.current = state
    if (state.kind === 'signedIn' && pushSupported()) void renewPush().catch(() => {})
    view.gated = mustSignIn(state, account.requireLogin, account.hasAccount)
  },
})

export const accountState = (): AccountState => view.current

/** The server requires an account and this device has none signed in: only the sign-in page is shown. */
export const signInRequired = (): boolean => view.gated

/** The developer view changes data only for the admin, or on a device that is used without an account. */
export const mayEditJson = (): boolean =>
  view.current.kind === 'signedIn' ? view.current.me.isAdmin : view.current.kind !== 'loading' && !account.hasAccount
