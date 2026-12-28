import { readSettings, SETTINGS_KEY } from '../settings/settings'

type Dict = Record<string, string>
type Params = Record<string, string | number>

// One file per language: a new <code>.json here is all it takes to offer it.
const dictionaries = Object.fromEntries(
  Object.entries(import.meta.glob<Dict>('./*.json', { eager: true, import: 'default' })).map(([path, dict]) => [path.slice(2, -5), dict]),
)
export const languages = Object.keys(dictionaries)
/** What a language calls itself: "Deutsch". */
export const languageName = (code: string): string => new Intl.DisplayNames([code], { type: 'language' }).of(code) ?? code

/** Look up `key` in `lang`, fall back to English, then to the key itself; fill `{name}` placeholders. */
export function translate(dicts: Record<string, Dict>, lang: string, key: string, params: Params = {}): string {
  const text = dicts[lang]?.[key] ?? dicts.en?.[key] ?? key
  return text.replace(/\{(\w+)\}/g, (match, name: string) => (name in params ? String(params[name]) : match))
}

/** First browser language (`de-AT` → `de`) that we support, else English. */
export function pickLanguage(preferred: readonly string[], supported: readonly string[]): string {
  return preferred.map((tag) => tag.toLowerCase().split('-')[0]).find((lang) => supported.includes(lang)) ?? 'en'
}

function chosenLanguage(): string | null {
  try {
    const { language } = readSettings(localStorage.getItem(SETTINGS_KEY))
    return languages.includes(language) ? language : null
  } catch {
    return null // storage blocked, or no browser (tests)
  }
}

// Fixed at the start; the options page reloads the app after a change.
export const language = chosenLanguage() ?? pickLanguage(typeof navigator === 'undefined' ? [] : navigator.languages, languages)

export function t(key: string, params?: Params): string {
  return translate(dictionaries, language, key, params)
}
