import { describe, expect, it } from 'vitest'
import hlcVectors from '../../../shared/sync-vectors/hlc.json'
import mergeVectors from '../../../shared/sync-vectors/merge.json'
import { isValidHlc, receive, tick, tooFarAhead } from './hlc'
import { applyChanges, wins, type FieldState } from './merge'

// The same vectors run in backend/tests/test_sync_vectors.py, so both sides order and merge alike.
describe('hybrid logical clock', () => {
  it.each(hlcVectors.tick)('tick: $why', (v) => expect(tick(v.last, v.now)).toBe(v.expect))
  it.each(hlcVectors.receive)('receive: $why', (v) => expect(receive(v.last, v.remote, v.now)).toBe(v.expect))
  it('orders by plain string comparison', () => {
    expect([...hlcVectors.ascending].reverse().sort()).toEqual(hlcVectors.ascending)
    expect(hlcVectors.ascending.every(isValidHlc)).toBe(true)
  })
  it.each(hlcVectors.invalid)('rejects %j', (h) => {
    expect(isValidHlc(h)).toBe(false)
    expect(() => tick(h, 0)).toThrow()
  })
  it.each(hlcVectors.tooFarAhead)('too far ahead: $hlc at $now', (v) => expect(tooFarAhead(v.hlc, v.now)).toBe(v.expect))
})

describe('merge', () => {
  it.each(mergeVectors.wins)('$why', (v) => expect(wins(v.current, v.incoming)).toBe(v.expect))

  it('converges whatever the order', () => {
    const { changes, expect: want, acceptedInOrder } = mergeVectors.converge
    const forward: FieldState = new Map()
    expect(applyChanges(forward, changes)).toHaveLength(acceptedInOrder)
    const backward: FieldState = new Map()
    applyChanges(backward, [...changes].reverse())
    expect(Object.fromEntries(forward)).toEqual(want)
    expect(Object.fromEntries(backward)).toEqual(want)
  })
})
