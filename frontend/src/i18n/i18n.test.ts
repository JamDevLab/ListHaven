/// <reference types="node" />
import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { languageName, languages, pickLanguage, translate } from './i18n'
import en from './en.json'
import de from './de.json'

describe('translate', () => {
  const dicts = { en: { hello: 'Hello {name}', only_en: 'English only' }, de: { hello: 'Hallo {name}' } }

  it('uses the requested language and fills parameters', () => {
    expect(translate(dicts, 'de', 'hello', { name: 'Anna' })).toBe('Hallo Anna')
  })

  it('falls back to English when a key is missing', () => {
    expect(translate(dicts, 'de', 'only_en')).toBe('English only')
  })

  it('returns the key itself when no language has it', () => {
    expect(translate(dicts, 'de', 'missing.key')).toBe('missing.key')
  })
})

describe('pickLanguage', () => {
  it('takes the first supported browser language', () => {
    expect(pickLanguage(['fr-FR', 'de-AT', 'en-US'], ['en', 'de'])).toBe('de')
  })

  it('defaults to English', () => {
    expect(pickLanguage(['fr-FR'], ['en', 'de'])).toBe('en')
  })
})

// Every key used in the code must exist in en.json (the reference language).
function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name: string) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.(svelte|ts)$/.test(name) && !name.endsWith('.test.ts') ? [path] : []
  })
}

describe('language files', () => {
  it('are found by their file name and named in their own language', () => {
    expect(languages.map(languageName)).toEqual(['Deutsch', 'English'])
  })

  const used = new Set(
    sourceFiles('src').flatMap((file) =>
      [...readFileSync(file, 'utf8').matchAll(/\bt\(\s*['"]([\w.]+)['"]/g)].map((m) => m[1]),
    ),
  )

  it('en.json contains every key used in the code', () => {
    expect([...used].filter((key) => !(key in en))).toEqual([])
  })

  it('de.json contains every key of en.json', () => {
    // Other languages may lag behind and fall back to English at runtime; German ships complete.
    expect(Object.keys(en).filter((key) => !(key in de))).toEqual([])
  })
})
