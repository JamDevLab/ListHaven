/** The address a link field opens, or `undefined`. Web addresses only: a shared list can hold what someone else typed. */
export function webUrl(value: unknown): string | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined
  const text = value.trim()
  try {
    return new URL(/^https?:/i.test(text) ? text : `https://${text}`).href
  } catch {
    return undefined
  }
}

/** Short name of a link: "example.org". */
export const linkHost = (url: string): string => new URL(url).host.replace(/^www\./, '')
