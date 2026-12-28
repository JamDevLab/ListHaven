import { expect, it } from 'vitest'
import { firstCharacters, initials } from './initials'

it('takes the first letter of the first and last word', () => {
  expect(['Anna Maria Berg', 'anna', ' Özil ', '😀 Max', ''].map(initials)).toEqual(['AB', 'A', 'Ö', '😀M', ''])
})

it('counts an emoji made of several parts as one character', () => {
  expect([firstCharacters(' 👨‍👩‍👧🇩🇪x', 2), firstCharacters('Mama', 2)]).toEqual(['👨‍👩‍👧🇩🇪', 'Ma'])
})
