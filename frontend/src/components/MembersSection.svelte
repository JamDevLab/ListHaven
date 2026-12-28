<script lang="ts">
  // "Members" in the list settings: who is in the list, their roles, and invite links (owners only).
  // Talks to the server directly; the role changes reach the devices through the sync.
  import { IconTrash } from '../icons/ui'
  import { account, accountState } from '../account/account.svelte'
  import { ApiError, type InviteLink, type Member, type Role } from '../account/api'
  import { confirmDialog } from '../app/ask.svelte'
  import Avatar from './Avatar.svelte'
  import { route, sync, webAddress } from '../app/app.svelte'
  import { language, t } from '../i18n/i18n'
  import { unfold } from './motion'

  let { listId, listName, isOwner, memberCount }: { listId: string; listName: string; isOwner: boolean; memberCount?: number } = $props()

  const acct = $derived(accountState())
  const myId = $derived(acct.kind === 'signedIn' ? acct.me.id : null)

  // undefined while loading, null when the server does not know the list (not synced yet) or cannot be reached
  let members = $state<Member[] | null | undefined>(undefined)
  let links = $state<InviteLink[]>([])
  let error = $state<string | null>(null)

  async function load() {
    members = await account.members(listId)
    links = isOwner ? await account.api.links(listId).catch(() => []) : []
  }
  // Loads again when the member count changes (someone joined or left, seen through the sync).
  $effect(() => {
    void memberCount
    if (myId) void load()
  })

  /** Runs a server call; a refusal shows as a message, then the section shows the server's state again. */
  async function act(call: () => Promise<unknown>) {
    error = null
    try {
      await call()
    } catch (e) {
      error = t(e instanceof ApiError && e.status === 409 ? 'members.needsOwner' : 'members.failed')
    }
    await load()
    void sync.syncNow() // role and member count rows
  }

  async function remove(m: Member) {
    const ok = await confirmDialog({
      title: t('members.removeTitle'),
      message: t('members.removeMessage', { name: m.displayName, list: listName }),
      confirmLabel: t('members.remove'),
      danger: true,
    })
    if (ok) await act(() => account.api.removeMember(listId, m.userId))
  }

  let newRole = $state<'editor' | 'viewer'>('editor')
  let registrations = $state(1)
  let created = $state<{ link: string; expiresAt: number } | null>(null)
  let copied = $state(false)
  let linkInput = $state<HTMLInputElement>()

  async function createLink() {
    copied = false
    await act(async () => {
      const { token, expiresAt } = await account.api.createLink(listId, {
        role: newRole,
        registrations: account.openRegistration ? registrations : 0,
      })
      created = { link: `${await webAddress()}/#/join/${token}`, expiresAt }
    })
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(created!.link)
      copied = true
    } catch {
      linkInput?.select() // no clipboard permission: selected text still copies with Ctrl+C
    }
  }
  const share = () => navigator.share({ title: listName, url: created!.link }).catch(() => {})
  const day = (ms: number) => new Date(ms).toLocaleDateString(language)
</script>

<section>
  {#if !myId}
    <p class="hint">{t('members.signIn')}</p>
    <button class="btn" onclick={() => route.openSettings('account')}>{t('members.toAccount')}</button>
  {:else if members === undefined}
    <p class="hint">{t('members.loading')}</p>
  {:else if members === null}
    <p class="hint">{t('members.unavailable')}</p>
  {:else}
    <ul>
      {#each members as m (m.userId)}
        <li>
          <Avatar person={m} size={30} />
          <span class="who">
            <span>{m.displayName}{m.userId === myId ? ` (${t('members.you')})` : ''}</span>
            <small>@{m.handle}</small>
          </span>
          {#if isOwner}
            <select
              aria-label={t('members.roleOf', { name: m.displayName })}
              value={m.role}
              onchange={(e) => act(() => account.api.setRole(listId, m.userId, e.currentTarget.value as Role))}
            >
              {#each ['owner', 'editor', 'viewer'] as r (r)}<option value={r}>{t(`role.${r}`)}</option>{/each}
            </select>
            {#if m.userId !== myId}
              <button class="ib" aria-label={t('members.removeOf', { name: m.displayName })} onclick={() => remove(m)}><IconTrash size={16} /></button>
            {/if}
          {:else}
            <span class="role">{t(`role.${m.role}`)}</span>
          {/if}
        </li>
      {/each}
    </ul>

    {#if isOwner}
      <h4>{t('members.links')}</h4>
      {#if links.length}
        <ul>
          {#each links as l (l.id)}
            <li out:unfold>
              <span class="who">
                <span>{t(`role.${l.role}`)}</span>
                <small>
                  {t('members.linkUntil', { date: day(l.expiresAt) })}{account.openRegistration ? ` · ${t('members.signUpsLeft', { n: l.registrationsLeft })}` : ''}
                </small>
              </span>
              <button class="btn small" onclick={() => act(() => account.api.revokeLink(listId, l.id))}>{t('members.revoke')}</button>
            </li>
          {/each}
        </ul>
      {:else}
        <p class="hint">{t('members.noLinks')}</p>
      {/if}

      <div class="new">
        <label>
          <span>{t('members.linkRole')}</span>
          <select bind:value={newRole}>
            <option value="editor">{t('role.editor')}</option>
            <option value="viewer">{t('role.viewer')}</option>
          </select>
        </label>
        {#if account.openRegistration}
          <label>
            <span>{t('members.signUps')}</span>
            <input type="number" min="0" max="20" bind:value={registrations} />
          </label>
        {/if}
        <button class="btn" onclick={createLink}>{t('members.createLink')}</button>
      </div>
      {#if account.openRegistration}<small class="hint">{t('members.signUpsHint')}</small>{/if}
      {#if created}
        <div class="link" transition:unfold>
          <input readonly value={created.link} bind:this={linkInput} onfocus={(e) => e.currentTarget.select()} aria-label={t('members.link')} />
          <button class="btn" onclick={copy}>{copied ? t('account.copied') : t('account.copy')}</button>
          {#if 'share' in navigator}<button class="btn" onclick={share}>{t('members.share')}</button>{/if}
        </div>
      {/if}
    {/if}
    {#if error}<p class="err" role="alert" transition:unfold>{error}</p>{/if}
  {/if}
</section>

<style>
  section {
    display: grid;
    gap: 8px;
  }
  h4 {
    margin: 6px 0 0;
    font-size: 13px;
    color: var(--muted);
  }
  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 6px;
  }
  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .who {
    flex: 1;
    min-width: 0;
    display: grid;
  }
  .who small,
  .hint {
    font-size: 12px;
    color: var(--muted);
  }
  p {
    margin: 0;
  }
  .role {
    font-size: 13px;
    color: var(--muted);
  }
  select,
  input {
    padding: 6px 8px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--tile);
    font: inherit;
    font-size: 14px;
    color: var(--ink);
    min-width: 0;
  }
  input[type='number'] {
    width: 64px;
  }
  .new {
    display: flex;
    flex-wrap: wrap;
    align-items: end;
    gap: 8px;
  }
  .new label {
    display: grid;
    gap: 4px;
    font-size: 12px;
    color: var(--muted);
  }
  .link {
    display: flex;
    gap: 6px;
  }
  .link input {
    flex: 1;
  }
  .btn {
    padding: 7px 12px;
    border: 1px solid var(--line);
    border-radius: 8px;
    background: var(--bg);
    color: var(--ink);
    font: inherit;
    font-size: 14px;
    cursor: pointer;
    justify-self: start;
  }
  .btn.small {
    padding: 4px 10px;
    font-size: 13px;
  }
  @media (hover: hover) {
    .btn:hover,
    .ib:hover {
      background: var(--tile);
    }
  }
  .ib {
    width: 32px;
    height: 32px;
    display: grid;
    place-items: center;
    border: 0;
    border-radius: 8px;
    background: none;
    color: var(--muted);
    cursor: pointer;
  }
  .err {
    color: var(--danger);
    font-size: 13px;
  }
</style>
