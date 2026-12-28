import { describe, expect, it } from 'vitest'
import { formatQuantity, parseAmount, parseLeadingQuantity } from './quantity'

const units = ['pcs', 'g', 'kg', 'ml', 'l']

describe('parseLeadingQuantity', () => {
  it.each([
    ['1/2 Graubrot', 0.5, undefined, 'Graubrot'],
    ['1 1/2 kg Mehl', 1.5, 'kg', 'Mehl'],
    ['½ Brot', 0.5, undefined, 'Brot'],
    ['1½ Brot', 1.5, undefined, 'Brot'],
    ['0,5 l Milch', 0.5, 'l', 'Milch'],
    ['1.5 L Milch', 1.5, 'l', 'Milch'],
    ['2 Eier', 2, undefined, 'Eier'],
  ])('%s', (input, quantity, unit, title) => {
    expect(parseLeadingQuantity(input, units)).toEqual({ quantity, ...(unit && { unit }), title })
  })

  it('leaves plain titles alone', () => {
    expect(parseLeadingQuantity('Milch', units)).toEqual({ title: 'Milch' })
    expect(parseLeadingQuantity('5', units)).toEqual({ title: '5' })
    expect(parseLeadingQuantity('1/0 Brot', units)).toEqual({ title: '1/0 Brot' })
  })
})

describe('parseAmount', () => {
  it('accepts fractions and decimals', () => {
    expect(parseAmount('1/2')).toBe(0.5)
    expect(parseAmount('0,5')).toBe(0.5)
    expect(parseAmount('1 ½')).toBe(1.5)
    expect(parseAmount('abc')).toBeUndefined()
  })
})

describe('formatQuantity', () => {
  it('shows halves, quarters and thirds as fractions', () => {
    expect(formatQuantity(1.5, 'de')).toBe('1½')
    expect(formatQuantity(0.5, 'de')).toBe('½')
    expect(formatQuantity(0.75, 'en')).toBe('¾')
    expect(formatQuantity(1 / 3, 'en')).toBe('⅓')
    expect(formatQuantity(2, 'en')).toBe('2')
  })
  it('uses the locale separator for other decimals', () => {
    expect(formatQuantity(1.2, 'de')).toBe('1,2')
    expect(formatQuantity(1.2, 'en')).toBe('1.2')
  })
})
