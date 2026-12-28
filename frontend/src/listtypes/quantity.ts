// Quantities typed as text ("1/2", "1 1/2", "½", "0,5") and their display ("1½").

const GLYPHS: Record<string, number> = { '½': 1 / 2, '¼': 1 / 4, '¾': 3 / 4, '⅓': 1 / 3, '⅔': 2 / 3 }
const G = '[½¼¾⅓⅔]'
const AMOUNT = `(\\d+)\\s*(${G})|(\\d+)\\s+(\\d+)/(\\d+)|(\\d+)/(\\d+)|(${G})|(\\d+(?:[.,]\\d+)?)`
const AMOUNT_RE = new RegExp(`^(?:${AMOUNT})$`)
const LEADING_RE = new RegExp(`^\\s*(?:${AMOUNT})\\s+(\\S.*)$`)

const valueOf = (m: RegExpMatchArray): number | undefined => {
  if (m[2]) return Number(m[1]) + GLYPHS[m[2]]
  if (m[3]) return Number(m[5]) ? Number(m[3]) + Number(m[4]) / Number(m[5]) : undefined
  if (m[6]) return Number(m[7]) ? Number(m[6]) / Number(m[7]) : undefined
  if (m[8]) return GLYPHS[m[8]]
  return Number(m[9].replace(',', '.'))
}

/** A whole typed amount ("1/2", "1,5") as a number; undefined when it is not one. */
export const parseAmount = (raw: string): number | undefined => {
  const m = raw.trim().match(AMOUNT_RE)
  return m ? valueOf(m) : undefined
}

/** Splits "1/2 kg Mehl" into quantity, optional unit (one of `units`, e.g. "kg") and title. */
export function parseLeadingQuantity(input: string, units: readonly string[] = []): { quantity?: number; unit?: string; title: string } {
  const m = input.match(LEADING_RE)
  const quantity = m ? valueOf(m) : undefined
  if (!m || quantity === undefined) return { title: input.trim() }
  let title = m[10].trim()
  const [word, ...rest] = title.split(/\s+/)
  const unit = units.find((u) => u.toLowerCase() === word.toLowerCase())
  if (unit && rest.length) title = rest.join(' ')
  return { quantity, ...(unit && rest.length && { unit }), title }
}

const FRACTIONS: [number, string][] = [[1 / 4, '¼'], [1 / 3, '⅓'], [1 / 2, '½'], [2 / 3, '⅔'], [3 / 4, '¾']]

/** 1.5 → "1½", 0.25 → "¼"; other decimals with the locale's separator. */
export function formatQuantity(n: number, locale: string): string {
  const whole = Math.floor(n + 0.01)
  const glyph = FRACTIONS.find(([f]) => Math.abs(n - whole - f) < 0.01)?.[1]
  if (glyph) return `${whole || ''}${glyph}`
  return n.toLocaleString(locale, { maximumFractionDigits: 2 })
}
