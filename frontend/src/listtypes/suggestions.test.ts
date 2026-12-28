import { describe, expect, it } from 'vitest'
import type { Task } from '../tasks/task'
import { bestCompletion, buildFirstFill, normalize, oftenBought, score, suggestionId, type Suggestion } from './suggestions'

const NOW = Date.parse('2026-11-26T12:00:00Z')
const DAY = 864e5
const sug = (name: string, uses: number, daysAgo = 0, rest: Partial<Suggestion> = {}): Suggestion => ({
  id: suggestionId('l1', name),
  listId: 'l1',
  name,
  uses,
  lastUsedAt: NOW - daysAgo * DAY,
  ...rest,
})
const task = (title: string, extra: Partial<Task> = {}): Task => ({ id: title + Math.random(), listId: 'l1', parentId: null, title, done: false, position: 'a0', attrs: {}, ...extra })

describe('normalize and id', () => {
  it('trims, lower-cases and collapses spaces', () => {
    expect(normalize('  Oat   MILK ')).toBe('oat milk')
  })
  it('gives one id per normalized name, safe for the server', () => {
    expect(suggestionId('l1', 'Milch')).toBe(suggestionId('l1', ' milch '))
    expect(suggestionId('l1', 'Milch')).not.toBe(suggestionId('l1', 'Milch 2'))
    expect(suggestionId('l1', 'Käse & Brötchen 🥖')).toMatch(/^l1:[a-z0-9]{1,13}$/)
  })
})

describe('score', () => {
  it('counts uses and halves after 14 days', () => {
    expect(score({ uses: 4, lastUsedAt: NOW }, NOW)).toBe(4)
    expect(score({ uses: 4, lastUsedAt: NOW - 14 * DAY }, NOW)).toBe(2)
  })
  it('a recent item beats a more used old one', () => {
    expect(score(sug('a', 3, 1), NOW)).toBeGreaterThan(score(sug('b', 10, 120), NOW))
  })
})

describe('bestCompletion', () => {
  const all = [sug('Milch', 5), sug('Mineralwasser', 9), sug('Milchreis', 1), sug('Brot', 3), sug('Gone', 99, 0, { deleted: true })]
  it('takes the highest scoring name that continues the text, ignoring case', () => {
    expect(bestCompletion(all, 'mi', NOW)?.name).toBe('Mineralwasser')
    expect(bestCompletion(all, 'MILC', NOW)?.name).toBe('Milch')
  })
  it('needs one character and something left to add', () => {
    expect(bestCompletion(all, '', NOW)).toBeUndefined()
    expect(bestCompletion(all, '  ', NOW)).toBeUndefined()
    expect(bestCompletion(all, 'Brot', NOW)).toBeUndefined()
    expect(bestCompletion(all, 'x', NOW)).toBeUndefined()
  })
  it('skips forgotten suggestions', () => {
    expect(bestCompletion(all, 'go', NOW)).toBeUndefined()
  })
})

describe('oftenBought', () => {
  it('ranks by score, leaves out open items and forgotten ones, and caps the count', () => {
    const all = Array.from({ length: 10 }, (_, i) => sug(`Item ${i}`, i + 1))
    const open = new Set([normalize('Item 9')])
    const got = oftenBought([...all, sug('Old', 50, 0, { deleted: true })], open, NOW)
    expect(got.map((s) => s.name)).toEqual(['Item 8', 'Item 7', 'Item 6', 'Item 5', 'Item 4', 'Item 3', 'Item 2', 'Item 1'])
  })
})

describe('buildFirstFill', () => {
  it('counts tasks per name, keeps the newest fields, includes done tasks, skips deleted and subtasks', () => {
    const fill = buildFirstFill('l1', [
      task('Milch', { done: true, doneAt: '2026-11-01T10:00:00Z', attrs: { quantity: 1, unit: 'l' } }),
      task('milch ', { createdAt: '2026-11-20T10:00:00Z', attrs: { quantity: 2, unit: 'l', category: 'Milch & Käse' }, icon: 'milk' }),
      task('Brot', { createdAt: '2026-11-10T10:00:00Z' }),
      task('Weg', { deleted: true }),
      task('Sub', { parentId: 'x' }),
    ])
    expect(fill).toHaveLength(2)
    expect(fill.find((s) => s.name === 'milch')).toMatchObject({
      uses: 2, quantity: 2, unit: 'l', category: 'Milch & Käse', icon: 'milk', lastUsedAt: Date.parse('2026-11-20T10:00:00Z'),
    })
    expect(fill.find((s) => s.name === 'Brot')).toMatchObject({ uses: 1, id: suggestionId('l1', 'Brot') })
  })
})
