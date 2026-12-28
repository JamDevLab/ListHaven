import { describe, expect, it, vi } from 'vitest'
vi.mock('./app.svelte', () => ({ apiFetch: fetch }))
const { keyToBytes } = await import('./webpush')

describe('keyToBytes', () => {
  it('decodes base64url without padding', () => {
    expect([...keyToBytes('-_8')]).toEqual([251, 255])
    expect(keyToBytes('AQID').length).toBe(3)
  })
})
