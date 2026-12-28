const characters = new Intl.Segmenter()

/** At most `n` characters as people count them: an emoji is one, however it is stored. */
export const firstCharacters = (text: string, n: number): string => [...characters.segment(text.trim())].slice(0, n).map((s) => s.segment).join('')

/** "Anna Maria Berg" → "AB", "anna" → "A". */
export function initials(name: string): string {
  const words = name.trim().split(/\s+/)
  return (firstCharacters(words[0], 1) + (words.length > 1 ? firstCharacters(words.at(-1)!, 1) : '')).toUpperCase()
}
