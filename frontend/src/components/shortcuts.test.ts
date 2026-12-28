import { describe, expect, it } from 'vitest'
import { actionFor, type KeyInfo } from './shortcuts'

const k = (key: string, o: Partial<KeyInfo> = {}) =>
  actionFor({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, altGraph: false, targetIsTyping: false, ...o })

describe('actionFor', () => {
  it('maps plain keys', () => {
    expect(k('n')).toBe('newTask')
    expect(k('j')).toBe('next')
    expect(k(' ')).toBe('toggleDone')
    expect(k('3')).toBe('list3')
    expect(k('?', { shiftKey: true })).toBe('help')
  })
  it('ignores typing and Ctrl/Meta', () => {
    expect(k('n', { targetIsTyping: true })).toBeNull()
    expect(k('n', { ctrlKey: true })).toBeNull()
    expect(k('n', { metaKey: true })).toBeNull()
  })
  it('takes [ and ] from a German keyboard, where Windows reports AltGr as Ctrl+Alt', () => {
    expect(k('[', { altGraph: true, ctrlKey: true, altKey: true })).toBe('prevList')
    expect(k(']', { altGraph: true })).toBe('nextList')
    expect(k('[', { ctrlKey: true, altKey: true })).toBeNull()
    expect(k('/', { shiftKey: true })).toBe('search')
  })
  it('opens the search with Ctrl/Cmd+K', () => {
    expect(k('k', { ctrlKey: true })).toBe('search')
    expect(k('k', { metaKey: true })).toBe('search')
    expect(k('k', { ctrlKey: true, targetIsTyping: true })).toBeNull()
  })
  it('without single keys leaves only keys that type nothing', () => {
    const off = (key: string, o: Partial<KeyInfo> = {}) =>
      actionFor({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, altGraph: false, targetIsTyping: false, ...o }, false)
    for (const key of ['n', 'x', '?', '3', '/']) expect(off(key)).toBeNull()
    expect(off('[', { altGraph: true, ctrlKey: true, altKey: true })).toBeNull()
    expect(off('ArrowDown')).toBe('next')
    expect(off('Delete')).toBe('delete')
    expect(off(' ')).toBe('toggleDone')
    expect(off('k', { ctrlKey: true })).toBe('search')
  })
  it('uses Alt only for moving', () => {
    expect(k('ArrowUp', { altKey: true })).toBe('moveUp')
    expect(k('ArrowRight', { altKey: true })).toBe('columnRight')
    expect(k('ArrowDown', { altKey: true })).toBe('moveDown')
    expect(k('n', { altKey: true })).toBeNull()
    expect(k('ArrowUp')).toBe('prev')
  })
})
