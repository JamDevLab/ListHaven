import { describe, expect, it } from 'vitest'
import { formatRoute, parseRoute } from './route'

describe('routes', () => {
  it('reads the shown lists and an open task', () => {
    expect(parseRoute('#/list/a,b/task/t1')).toEqual({ listIds: ['a', 'b'], taskId: 't1' })
  })

  it('treats an empty or unknown hash as no list', () => {
    expect(parseRoute('')).toEqual({ listIds: [], taskId: null })
    expect(parseRoute('#/nonsense')).toEqual({ listIds: [], taskId: null })
    expect(parseRoute('#/list/%')).toEqual({ listIds: [], taskId: null })
  })

  it('writes what it reads', () => {
    expect(formatRoute({ listIds: ['a', 'b'], taskId: 't1' })).toBe('#/list/a,b/task/t1')
    expect(formatRoute({ listIds: ['a'], taskId: null })).toBe('#/list/a')
  })
})

describe('options page', () => {
  it('has its own address', () => {
    expect(parseRoute('#/settings')).toEqual({ listIds: [], taskId: null, page: 'settings' })
    expect(formatRoute({ listIds: [], taskId: null, page: 'settings' })).toBe('#/settings')
    expect(parseRoute('#/settings/data')).toEqual({ listIds: [], taskId: null, page: 'settings', section: 'data' })
    expect(formatRoute({ listIds: [], taskId: null, page: 'settings', section: 'data' })).toBe('#/settings/data')
  })
})

describe('pages across all lists', () => {
  it('keep their place under an open task', () => {
    expect(parseRoute('#/today')).toEqual({ listIds: [], taskId: null, page: 'today' })
    expect(parseRoute('#/search/task/t1')).toEqual({ listIds: [], taskId: 't1', page: 'search' })
    expect(formatRoute({ listIds: [], taskId: 't1', page: 'search' })).toBe('#/search/task/t1')
    expect(formatRoute({ listIds: [], taskId: null, page: 'today' })).toBe('#/today')
  })
})

describe('invite page', () => {
  it('carries the token from the invite link', () => {
    expect(formatRoute(parseRoute('#/reset/abc_-123'))).toBe('#/reset/abc_-123')
    expect(formatRoute(parseRoute('#/oidc/abc_-123'))).toBe('#/oidc/abc_-123')
    expect(parseRoute('#/invite/abc_-123')).toEqual({ listIds: [], taskId: null, page: 'invite', token: 'abc_-123' })
    expect(formatRoute({ listIds: [], taskId: null, page: 'invite', token: 'abc_-123' })).toBe('#/invite/abc_-123')
  })
})

describe('join page', () => {
  it('carries the token from a list invite link', () => {
    expect(parseRoute('#/join/abc_-123')).toEqual({ listIds: [], taskId: null, page: 'join', token: 'abc_-123' })
    expect(formatRoute({ listIds: [], taskId: null, page: 'join', token: 'abc_-123' })).toBe('#/join/abc_-123')
  })
})
