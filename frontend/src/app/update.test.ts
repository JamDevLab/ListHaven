import { describe, expect, it, vi } from 'vitest'
vi.mock('virtual:pwa-register', () => ({ registerSW: () => async () => {} }))
vi.mock('./app.svelte', () => ({ apiFetch: fetch }))
const { outdatedSide } = await import('./update.svelte')

describe('app version check', () => {
  it('names the side that is a minor or major version behind', () => {
    expect(outdatedSide('0.5.0', '0.4.9')).toBe('app')
    expect(outdatedSide('1.0.0', '0.9.0')).toBe('app')
    expect(outdatedSide('0.4.0', '0.5.0')).toBe('server')
    expect(outdatedSide('0.10.0', '1.0.0')).toBe('server')
  })
  it('ignores a patch release', () => {
    expect(outdatedSide('0.4.3', '0.4.0')).toBeNull()
    expect(outdatedSide('0.4.0', '0.4.3')).toBeNull()
  })
})
