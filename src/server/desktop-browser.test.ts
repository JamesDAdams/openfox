import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  callDesktopBrowser,
  isDesktopBrowserAvailable,
  isLoopbackBridgeUrl,
  registerDesktopBrowserBridge,
  unregisterDesktopBrowserBridge,
} from './desktop-browser.js'
import { loadDefaultSkills } from './skills/registry.js'

afterEach(() => {
  unregisterDesktopBrowserBridge()
})

describe('desktop-browser bridge registry', () => {
  it('accepts only loopback HTTP bridge URLs', () => {
    expect(isLoopbackBridgeUrl('http://127.0.0.1:51234')).toBe(true)
    expect(isLoopbackBridgeUrl('http://localhost:51234')).toBe(true)
    expect(isLoopbackBridgeUrl('https://evil.example.com')).toBe(false)
    expect(isLoopbackBridgeUrl('http://192.168.1.10:51234')).toBe(false)
  })

  it('registers, forwards actions with Bearer token, and unregisters cleanly', async () => {
    expect(isDesktopBrowserAvailable()).toBe(false)
    expect(registerDesktopBrowserBridge({ url: 'http://evil.example.com', token: 'abc' })).toBe(false)
    expect(registerDesktopBrowserBridge({ url: 'http://127.0.0.1:54321', token: 'secret-token' })).toBe(true)
    expect(isDesktopBrowserAvailable()).toBe(true)

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ ok: true, data: { url: 'https://example.com' } }),
    }) as unknown as typeof fetch

    const result = await callDesktopBrowser('open', { url: 'https://example.com' }, fetchMock)
    expect(result.ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      'http://127.0.0.1:54321/action',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ Authorization: 'Bearer secret-token' }),
      }),
    )

    unregisterDesktopBrowserBridge('http://127.0.0.1:54321')
    expect(isDesktopBrowserAvailable()).toBe(false)
  })

  it('replaces the default browser skill with browser-desktop when bridge is connected', async () => {
    const withoutDesktop = await loadDefaultSkills()
    expect(withoutDesktop.some((s) => s.metadata.id === 'browser')).toBe(true)
    expect(withoutDesktop.some((s) => s.metadata.id === 'browser-desktop')).toBe(false)

    registerDesktopBrowserBridge({ url: 'http://127.0.0.1:54321', token: 'secret-token' })
    const withDesktop = await loadDefaultSkills()
    expect(withDesktop.some((s) => s.metadata.id === 'browser-desktop')).toBe(true)
    expect(withDesktop.some((s) => s.metadata.id === 'browser')).toBe(false)
  })
})
