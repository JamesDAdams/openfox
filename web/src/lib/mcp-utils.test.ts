import { describe, expect, it } from 'vitest'
import { mcpOAuthAvailable } from './mcp-utils'

describe('mcpOAuthAvailable', () => {
  it('is available for an http server with no config flag (an APM-provided http server)', () => {
    expect(mcpOAuthAvailable({ transport: 'http' })).toBe(true)
  })

  it('is not available for a stdio server', () => {
    expect(mcpOAuthAvailable({ transport: 'stdio', oauth: true })).toBe(false)
  })

  it('is available when oauth is explicitly on, headers or not', () => {
    expect(mcpOAuthAvailable({ transport: 'http', oauth: true, headers: { 'X-Key': 'v' } })).toBe(true)
  })

  it('is not offered on an http server that only authenticates through static headers', () => {
    expect(mcpOAuthAvailable({ transport: 'http', headers: { 'X-Api-Key': 'v' } })).toBe(false)
  })
})
