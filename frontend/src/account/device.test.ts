import { expect, it } from 'vitest'
import { deviceLabel } from './device'

it('names browser and system', () => {
  const chrome = 'AppleWebKit/537.36 (KHTML, like Gecko) Chrome/158.0.0.0'
  expect(deviceLabel(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36`)).toBe('Chrome · Windows')
  expect(deviceLabel(`Mozilla/5.0 (Windows NT 10.0; Win64; x64) ${chrome} Safari/537.36 Edg/158.0.0.0`)).toBe('Edge · Windows')
  expect(deviceLabel(`Mozilla/5.0 (Linux; Android 16; Pixel 9 Build/X; wv) ${chrome} Mobile Safari/537.36`)).toBe('App · Pixel 9')
  expect(deviceLabel(`Mozilla/5.0 (Linux; Android 10; K) ${chrome} Mobile Safari/537.36`)).toBe('Chrome · Android')
  expect(deviceLabel('Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0')).toBe('Firefox · Android')
  expect(deviceLabel('Mozilla/5.0 (X11; Linux x86_64; rv:145.0) Gecko/20100101 Firefox/145.0')).toBe('Firefox · Linux')
  expect(deviceLabel('curl/8')).toBeNull()
  expect(deviceLabel(null)).toBeNull()
})
