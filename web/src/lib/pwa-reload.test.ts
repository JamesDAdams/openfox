// @vitest-environment happy-dom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { reloadWithFreshAssets } from './pwa-reload'

const reloadMock = vi.fn()

beforeEach(() => {
  Object.defineProperty(window, 'location', {
    writable: true,
    value: { reload: reloadMock },
  })
  reloadMock.mockReset()
})

afterEach(() => {
  Reflect.deleteProperty(navigator, 'serviceWorker')
  Reflect.deleteProperty(globalThis, 'caches')
})

describe('reloadWithFreshAssets', () => {
  it('unregisters service workers and clears caches before reloading', async () => {
    const unregister = vi.fn().mockResolvedValue(true)
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { getRegistrations: vi.fn().mockResolvedValue([{ unregister }]) },
    })
    const del = vi.fn().mockResolvedValue(true)
    Object.defineProperty(globalThis, 'caches', {
      configurable: true,
      value: { keys: vi.fn().mockResolvedValue(['workbox-precache']), delete: del },
    })

    await reloadWithFreshAssets()

    expect(unregister).toHaveBeenCalledTimes(1)
    expect(del).toHaveBeenCalledWith('workbox-precache')
    expect(reloadMock).toHaveBeenCalledTimes(1)
    expect(unregister.mock.invocationCallOrder[0]).toBeLessThan(reloadMock.mock.invocationCallOrder[0]!)
  })

  it('still reloads when no service worker API exists', async () => {
    await reloadWithFreshAssets()
    expect(reloadMock).toHaveBeenCalledTimes(1)
  })
})
