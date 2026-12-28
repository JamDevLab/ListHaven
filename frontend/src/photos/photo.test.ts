import { expect, it } from 'vitest'
import { titleOfFile } from './photo'

it('takes a title from a file name somebody chose, and none from a name a camera or phone gave', () => {
  expect(titleOfFile('Garden_shed 2.jpeg')).toBe('Garden shed 2')
  expect(titleOfFile('Küche.png')).toBe('Küche')
  expect(titleOfFile('Image of a barn.jpg')).toBe('Image of a barn')
  for (const name of ['IMG_20261228_101500.jpg', 'DSC01234.JPG', 'PXL_20260101_120000123.jpg', '1000012345.jpg', 'Screenshot_20261228-101500.png', 'WhatsApp Image 2026-12-28 at 10.15.00.jpeg', '3f2b8c1e-9a4d-4c7b-8e21-0d5a6b7c8d9e.jpg', '.jpg']) {
    expect(titleOfFile(name), name).toBe('')
  }
})
