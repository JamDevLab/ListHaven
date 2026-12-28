import { describe, expect, it, vi } from 'vitest'
import { serverFetch, validServerAddress } from './server'

const recorder = () => vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) => new Response('{}'))

describe('server fetch', () => {
  it('in the browser passes requests through unchanged', async () => {
    const send = recorder()
    await serverFetch(async () => ({}), send)('/api/v1/me', { method: 'GET' })
    expect(send).toHaveBeenCalledWith('/api/v1/me', { method: 'GET' })
  })

  it('in the app sends API requests to the server with the device token', async () => {
    const send = recorder()
    await serverFetch(async () => ({ server: 'https://lists.example.org/', token: 'tok' }), send)('/api/v1/me', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
    })
    const [url, init] = send.mock.calls[0]
    expect(url).toBe('https://lists.example.org/api/v1/me')
    const headers = new Headers(init?.headers)
    expect(headers.get('authorization')).toBe('Bearer tok')
    expect(headers.get('x-listhaven-token')).toBe('1') // sign-ins answer with a token
    expect(headers.get('content-type')).toBe('application/json')
  })

  it('in the app without a token yet sends no Authorization header', async () => {
    const send = recorder()
    await serverFetch(async () => ({ server: 'https://lists.example.org' }), send)('/api/v1/auth/login')
    expect(new Headers(send.mock.calls[0][1]?.headers).has('authorization')).toBe(false)
  })
})

describe('server address', () => {
  it('accepts https addresses only and normalizes them', () => {
    expect(validServerAddress(' https://lists.example.org/ ')).toBe('https://lists.example.org')
    expect(validServerAddress('https://example.org/listhaven')).toBe('https://example.org/listhaven')
    expect(validServerAddress('lists.example.org')).toBe('https://lists.example.org')
    expect(validServerAddress('http://192.168.1.5:8066')).toBeNull()
    expect(validServerAddress('not a url')).toBeNull()
  })
})
