import { describe, expect, it } from 'vitest'
import { isHttpLoopbackUrl, resolvePluginIframeUrl, resolveSandboxAttribute } from './plugin-iframe'

describe('plugin-iframe helpers', () => {
  it('strips unsafe sandbox tokens and preserves allowlisted ones', () => {
    expect(
      resolveSandboxAttribute([
        'allow-scripts',
        'allow-same-origin',
        'allow-top-navigation' as never,
        'allow-downloads',
      ]),
    ).toBe('allow-scripts allow-same-origin allow-downloads')
  })

  it('falls back to default sandbox when empty or invalid', () => {
    expect(resolveSandboxAttribute(undefined)).toBe('allow-scripts allow-forms')
    expect(resolveSandboxAttribute(['allow-top-navigation' as never])).toBe('allow-scripts allow-forms')
  })

  it('detects loopback HTTP(S) URLs', () => {
    expect(isHttpLoopbackUrl('http://127.0.0.1:43123/a/abc')).toBe(true)
    expect(isHttpLoopbackUrl('http://localhost:8080/')).toBe(true)
    expect(isHttpLoopbackUrl('https://example.com/a/abc')).toBe(false)
    expect(isHttpLoopbackUrl('not-a-url')).toBe(false)
  })

  it('resolves direct loopback URL when allowed on loopback browser', () => {
    const resolved = resolvePluginIframeUrl('demo', 'http://127.0.0.1:43123/a/abc', {
      allowDirectLoopback: true,
    })
    expect(resolved.src).toBe('http://127.0.0.1:43123/a/abc')
    expect(resolved.externalUrl).toBe('http://127.0.0.1:43123/a/abc')
    expect(resolved.proxiedForRemote).toBe(false)
  })

  it('proxies HTTP URLs when allowDirectLoopback is false', () => {
    const resolved = resolvePluginIframeUrl('demo', 'http://127.0.0.1:43123/a/abc', {
      allowDirectLoopback: false,
    })
    expect(resolved.src).toBe('/api/plugins/demo/proxy?url=http%3A%2F%2F127.0.0.1%3A43123%2Fa%2Fabc')
    expect(resolved.externalUrl).toBe('http://127.0.0.1:43123/a/abc')
  })

  it('resolves relative asset URLs with session token and context', () => {
    const resolved = resolvePluginIframeUrl('demo', 'viewer.html', {
      token: 'tok123',
      context: { sessionId: 's1', projectId: 'p1' },
    })
    expect(resolved.src).toBe('/api/plugins/demo/assets/viewer.html?token=tok123&sessionId=s1&projectId=p1')
  })
})
