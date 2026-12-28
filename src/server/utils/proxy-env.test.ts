import { describe, it, expect, vi, beforeEach } from 'vitest'

const { mockGetSetting, mockReachable } = vi.hoisted(() => ({
  mockGetSetting: vi.fn<(key: string) => string | null>(),
  mockReachable: vi.fn<(url: string) => Promise<boolean>>(),
}))

vi.mock('../db/settings.js', () => ({
  getSetting: mockGetSetting,
  SETTINGS_KEYS: {
    PROXY_URL: 'network.proxyUrl',
    PROXY_AUTO_DETECT: 'network.proxyAutoDetect',
  },
}))

vi.mock('./proxy-probe.js', () => ({
  isProxyReachable: mockReachable,
}))

import { buildProxyEnv } from './shell.js'

function settings(values: Record<string, string | null>): void {
  mockGetSetting.mockImplementation((key) => values[key] ?? null)
}

describe('buildProxyEnv (child process proxy env)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    mockReachable.mockResolvedValue(true)
  })

  it('is empty when no proxy is configured', async () => {
    settings({ 'network.proxyUrl': null })
    expect(await buildProxyEnv()).toEqual({})
    expect(mockReachable).not.toHaveBeenCalled()
  })

  it('always uses the proxy when auto-detect is off', async () => {
    settings({ 'network.proxyUrl': 'http://localhost:9000', 'network.proxyAutoDetect': 'false' })
    expect(await buildProxyEnv()).toEqual({
      HTTP_PROXY: 'http://localhost:9000',
      HTTPS_PROXY: 'http://localhost:9000',
    })
    expect(mockReachable).not.toHaveBeenCalled()
  })

  it('goes direct when auto-detect is on and the proxy is not listening', async () => {
    settings({ 'network.proxyUrl': 'http://localhost:9000', 'network.proxyAutoDetect': 'true' })
    mockReachable.mockResolvedValue(false)
    expect(await buildProxyEnv()).toEqual({})
    expect(mockReachable.mock.calls[0]?.[0]).toBe('http://localhost:9000')
  })

  it('uses the proxy when auto-detect is on and the proxy answers', async () => {
    settings({ 'network.proxyUrl': 'http://localhost:9000', 'network.proxyAutoDetect': 'true' })
    expect(await buildProxyEnv()).toEqual({
      HTTP_PROXY: 'http://localhost:9000',
      HTTPS_PROXY: 'http://localhost:9000',
    })
  })
})
