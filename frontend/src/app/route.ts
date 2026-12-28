// The address bar holds what is on screen, so the phone's back button and reloads work:
// #/list/<id>[,<id>…][/task/<id>[/postpone]]  (desktop shows up to three lists side by side), #/settings[/<section>] for the options page,
// #/today, #/calendar and #/search for the pages across all lists (also with /task/<id>),
// #/invite/<token> for the page that signs up with an invite link, #/join/<token> for joining a shared list,
// #/reset/<token> for setting a new password, #/oidc/<code> on the way back from the sign-in provider.

/** Pages with tasks from all lists. */
export type AcrossPage = 'today' | 'calendar' | 'search'

export interface Route {
  listIds: string[]
  taskId: string | null
  /** A page instead of lists. */
  page?: 'settings' | 'invite' | 'join' | 'reset' | 'oidc' | AcrossPage
  /** From a notification: the task opens with the choice of a new time. */
  postpone?: true
  /** Set on the invite, join, reset and oidc pages. */
  token?: string
  /** The open part of the options page. */
  section?: string
}

export function parseRoute(hash: string): Route {
  try {
    return parse(hash)
  } catch {
    return { listIds: [], taskId: null } // decodeURIComponent throws on a broken link such as #/list/%
  }
}

function parse(hash: string): Route {
  const options = /^#\/settings(?:\/([a-z]+))?$/.exec(hash)
  if (options) return { listIds: [], taskId: null, page: 'settings', ...(options[1] && { section: options[1] }) }
  const across = /^#\/(today|calendar|search)(?:\/task\/([^/]+))?$/.exec(hash)
  if (across) return { listIds: [], taskId: across[2] ? decodeURIComponent(across[2]) : null, page: across[1] as AcrossPage }
  const invite = /^#\/(invite|join|reset|oidc)\/([^/]+)$/.exec(hash)
  if (invite) return { listIds: [], taskId: null, page: invite[1] as 'invite' | 'join' | 'reset' | 'oidc', token: decodeURIComponent(invite[2]) }
  const m = /^#\/list\/([^/]+)(?:\/task\/([^/]+)(\/postpone)?)?$/.exec(hash)
  if (!m) return { listIds: [], taskId: null }
  return { listIds: m[1].split(',').map(decodeURIComponent), taskId: m[2] ? decodeURIComponent(m[2]) : null, ...(m[3] && { postpone: true as const }) }
}

export function formatRoute({ listIds, taskId, page, token, section }: Route): string {
  if (page === 'settings' && section) return `#/settings/${section}`
  if (page === 'invite' || page === 'join' || page === 'reset' || page === 'oidc') return `#/${page}/${encodeURIComponent(token ?? '')}`
  const base = page ? `#/${page}` : `#/list/${listIds.map(encodeURIComponent).join(',')}`
  return taskId ? `${base}/task/${encodeURIComponent(taskId)}` : base
}
