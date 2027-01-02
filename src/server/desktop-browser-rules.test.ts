import { describe, expect, it } from 'vitest'
import { evaluateBrowserUrlRules, matchesBrowserUrlPattern, parseBrowserRules } from './desktop-browser-rules.js'

describe('desktop-browser-rules', () => {
  it('matches host, wildcard subdomain, prefix, and catch-all patterns', () => {
    expect(matchesBrowserUrlPattern('http://localhost:3000/app', 'localhost')).toBe(true)
    expect(matchesBrowserUrlPattern('https://api.github.com/repos', '*.github.com')).toBe(true)
    expect(matchesBrowserUrlPattern('https://github.com/JamesDAdams', '*.github.com')).toBe(true)
    expect(matchesBrowserUrlPattern('https://example.com/admin', 'https://example.com/admin')).toBe(true)
    expect(matchesBrowserUrlPattern('https://evil.com', 'localhost')).toBe(false)
  })

  it('enforces deny over allow and requires allow match when any allow rule exists', () => {
    const rules = [
      { mode: 'allow' as const, pattern: 'localhost' },
      { mode: 'deny' as const, pattern: 'http://localhost:9999' },
    ]
    expect(evaluateBrowserUrlRules('http://localhost:3000', rules)).toBe(true)
    expect(evaluateBrowserUrlRules('http://localhost:9999', rules)).toBe(false)
    expect(evaluateBrowserUrlRules('https://example.com', rules)).toBe(false)
  })

  it('parses JSON rule arrays safely', () => {
    expect(parseBrowserRules('invalid')).toEqual([])
    expect(parseBrowserRules(JSON.stringify([{ mode: 'allow', pattern: ' localhost ' }, { bad: true }]))).toEqual([
      { mode: 'allow', pattern: 'localhost' },
    ])
  })
})
