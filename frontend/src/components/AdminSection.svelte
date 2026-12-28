<script lang="ts">
  // Options → Server, for admins: the accounts, invite links for new ones, and (main admin) the backups.
  import { account } from '../account/account.svelte'
  import { ApiError, type AccountAction, type ServerOverview } from '../account/api'
  import { webAddress } from '../app/app.svelte'
  import { promptDialog } from '../app/ask.svelte'
  import { language, t } from '../i18n/i18n'
  import { IconDots } from '../icons/ui'
  import Avatar from './Avatar.svelte'
  import AvatarDialog from './AvatarDialog.svelte'
  import { megabytes } from './format'
  import ServerBackups from './ServerBackups.svelte'

  let overview = $state<ServerOverview | null>(null)
  let offline = $state(false)
  const reload = () => account.api.overview().then((o) => (overview = o), () => (offline = true))
  void reload()
  const date = (ms: number) => new Date(ms).toLocaleDateString(language)
  type User = ServerOverview['users'][number]

  const ERRORS: Record<number, string> = { 403: 'security.wrong', 404: 'admin.notAllowed', 409: 'admin.notAllowed', 429: 'account.error.rateLimited' }
  const errorText = (e: unknown) => t((e instanceof ApiError && ERRORS[e.status]) || 'account.error.network')

  /** What this admin may do with an account now. */
  const actionsFor = (u: User): AccountAction[] => [
    ...(overview?.isMainAdmin && !u.locked ? [u.isAdmin ? ('remove-admin' as const) : ('make-admin' as const)] : []),
    u.locked ? 'unlock' : 'lock',
    'delete',
  ]
  let picturing = $state<User | null>(null)
  let accountError = $state('')
  async function act(action: AccountAction, { handle, displayName: name }: User) {
    const own = await promptDialog({
      title: t(`admin.${action}Title`, { name }),
      message: `${t(`admin.${action}Message`, { name })} ${t('admin.confirmOwn')}`,
      label: t('admin.password'),
      password: true,
      confirmLabel: t(`admin.${action}`),
      danger: action === 'lock' || action === 'delete',
    })
    if (own === null) return
    accountError = ''
    await account.api.manageAccount(action, { handle, password: own }).catch((e) => (accountError = errorText(e)))
    await reload()
  }

  /** The link made last: an invite, or one for a new password. */
  let made = $state<{ label: string; link: string; hint: string } | null>(null)
  let linkError = $state('')
  let copied = $state(false)
  let linkInput = $state<HTMLInputElement>()
  async function makeLink(page: 'invite' | 'reset', label: string, create: () => Promise<{ token: string; expiresAt: number }>, hint: (expiresAt: number) => string) {
    linkError = ''
    copied = false
    made = null
    try {
      const { token, expiresAt } = await create()
      made = { label, link: `${await webAddress()}/#/${page}/${token}`, hint: hint(expiresAt) }
    } catch (e) {
      linkError = errorText(e)
    }
  }
  const createInvite = () => makeLink('invite', t('account.inviteLink'), account.createInvite, (at) => t('account.inviteExpires', { date: date(at) }))
  async function createReset({ handle, displayName: name }: User) {
    const own = await promptDialog({ title: t('admin.reset', { name }), message: t('admin.resetMessage', { name }), label: t('admin.password'), password: true, confirmLabel: t('admin.resetConfirm') })
    if (own === null) return
    await makeLink('reset', t('admin.resetLink', { name }), () => account.api.createReset({ handle, password: own }), (at) =>
      t('admin.resetHint', { date: new Date(at).toLocaleString(language, { dateStyle: 'medium', timeStyle: 'short' }) }),
    )
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(made!.link)
      copied = true
    } catch {
      // No clipboard permission (e.g. plain http): select the text so Ctrl+C works.
      linkInput?.select()
    }
  }

</script>

<section aria-labelledby="o-users">
  <h2 id="o-users">{t('admin.users')}</h2>
  {#if overview}
    <ul>
      {#each overview.users as u (u.handle)}
        <li>
          <Avatar person={u} size={32} />
          <div>
            <strong>{u.displayName}</strong> <span class="hint">({u.handle}{u.isAdmin ? ` · ${t('admin.admin')}` : ''})</span>{#if u.locked} <span class="locked">{t('admin.locked')}</span>{/if}
            <span class="hint line">
              {t('admin.since', { date: date(u.createdAt) })} · {u.lastSeenAt ? t('security.lastUsed', { date: date(u.lastSeenAt) }) : t('admin.notSignedIn')} · {t('admin.devices', { n: u.devices })}
            </span>
          </div>
          {#if u.mayManage}
            <!-- A native disclosure: opens and closes without script, also with the keyboard. -->
            <details>
              <summary aria-label={t('admin.manage', { name: u.displayName })} title={t('admin.manage', { name: u.displayName })}><IconDots size={18} /></summary>
              <div class="actions">
                <button class="btn" onclick={() => (picturing = u)}>{t('avatar.edit')}</button>
                {#if !u.locked}<button class="btn" onclick={() => createReset(u)}>{t('admin.resetShort')}</button>{/if}
                {#each actionsFor(u) as action (action)}
                  <button class={['btn', action === 'delete' && 'danger']} onclick={() => act(action, u)}>{t(`admin.${action}`)}</button>
                {/each}
              </div>
            </details>
          {/if}
        </li>
      {/each}
    </ul>
  {:else if offline}
    <p class="err" role="alert">{t('account.error.network')}</p>
  {/if}
  {#if accountError}<p class="err" role="alert">{accountError}</p>{/if}
  <button class="btn" onclick={createInvite}>{t('account.createInvite')}</button>
  {#if linkError}<p class="err" role="alert">{linkError}</p>{/if}
  {#if made}
    <label>{made.label}
      <span class="copyrow">
        <input readonly value={made.link} bind:this={linkInput} onfocus={(e) => e.currentTarget.select()} />
        <button type="button" class="btn" onclick={copy}>{copied ? t('account.copied') : t('account.copy')}</button>
      </span>
    </label>
    <p class="hint">{made.hint}</p>
  {/if}
</section>

{#if picturing}
  {@const { handle } = picturing}
  <AvatarDialog person={picturing} save={(avatar) => account.api.setAvatarOf(handle, avatar).then(reload)} onclose={() => (picturing = null)} />
{/if}

{#if overview}
  {#if overview.isMainAdmin}<ServerBackups {overview} {reload} />{/if}
  <p class="hint">{t('admin.server', { version: overview.version, size: megabytes(overview.databaseBytes) })}</p>
{/if}

<style>
  section {
    padding: 16px 0;
    border-bottom: 1px solid var(--line);
  }
  h2 {
    margin: 0 0 10px;
    font-size: 13px;
    font-weight: 600;
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0 0 14px;
    padding: 0;
    display: grid;
    gap: 10px;
  }
  li {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    max-width: 480px;
  }
  li > div {
    flex: 1;
    min-width: 0;
  }
  details {
    display: contents;
  }
  summary {
    display: grid;
    place-items: center;
    flex: none;
    width: 40px;
    height: 40px;
    border-radius: 8px;
    color: var(--muted);
    cursor: pointer;
  }
  summary::-webkit-details-marker {
    display: none;
  }
  @media (hover: hover) {
    summary:hover {
      background: var(--tile);
      color: var(--ink);
    }
  }
  .actions {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
  }
  .btn.danger,
  .locked {
    color: var(--danger);
  }
  .locked {
    font-size: 13px;
  }
  .line {
    display: block;
  }
  p {
    margin: 8px 0 0;
  }
  .hint {
    font-size: 13px;
    color: var(--muted);
  }
  .err {
    font-size: 13px;
    color: var(--danger);
  }
  label {
    display: grid;
    gap: 4px;
    margin-top: 10px;
    font-size: 13px;
    color: var(--muted);
  }
  input {
    flex: 1;
    height: 36px;
    min-width: 0;
    padding: 0 10px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
  }
  .copyrow {
    display: flex;
    gap: 8px;
  }
  .btn {
    justify-self: start;
    height: 36px;
    padding: 0 14px;
    border: 1px solid var(--line);
    border-radius: 9px;
    background: var(--bg);
    color: var(--ink);
    cursor: pointer;
  }
  @media (hover: hover) {
    .btn:hover {
      background: var(--tile);
    }
  }
</style>
