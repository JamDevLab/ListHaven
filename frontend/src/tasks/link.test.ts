import { expect, it } from 'vitest'
import { linkHost, webUrl } from './link'

it.each([
  ['https://example.org/a?b=1', 'https://example.org/a?b=1'],
  [' example.org/shop ', 'https://example.org/shop'],
  ['', undefined],
  [undefined, undefined],
  ['two words', undefined],
])('webUrl(%s)', (value, url) => expect(webUrl(value)).toBe(url))

it('never gives a script address', () => {
  for (const bad of ['javascript:alert(1)', ' JavaScript:alert(1)', 'data:text/html,<script>alert(1)</script>']) expect(webUrl(bad) ?? 'https:').toMatch(/^https:/)
})

it('names a link by its host', () => expect(linkHost('https://www.example.org/x')).toBe('example.org'))
