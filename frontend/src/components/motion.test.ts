import { describe, expect, it } from 'vitest'
import { isRecentChange, markingChanges, markTick, markUserChange, tickLeft } from './motion'

describe('motion gate', () => {
  it('counts a change as recent for a short moment only', () => {
    markUserChange(1000)
    expect(isRecentChange(1500)).toBe(true)
    expect(isRecentChange(2000)).toBe(false)
  })

  it('marks a change when a wrapped store method is called and passes its result through', async () => {
    markUserChange(-10_000)
    const store = markingChanges({ add: async (n: number) => n + 1, all: async () => [] }, ['add'])
    await store.all()
    expect(isRecentChange()).toBe(false)
    expect(await store.add(1)).toBe(2)
    expect(isRecentChange()).toBe(true)
  })

  it('holds query results back only while a tick is drawn', () => {
    markTick(1000)
    expect(tickLeft(1000)).toBeGreaterThan(0)
    expect(tickLeft(2000)).toBe(0)
  })
})
