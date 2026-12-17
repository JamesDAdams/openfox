import { beforeEach, describe, expect, it, vi } from 'vitest'
import { authFetch } from './api'
import { clearCache } from './resourceCache'
import { changelogResource, fetchChangelog } from './resources'

vi.mock('./api', () => ({
  authFetch: vi.fn(),
}))

function jsonResponse(data: unknown): Response {
  return { ok: true, json: () => Promise.resolve(data) } as unknown as Response
}

describe('fetchChangelog', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    clearCache()
  })

  it('asks for no parameters by default', async () => {
    vi.mocked(authFetch).mockResolvedValue(jsonResponse({ content: '# Changelog' }))
    await fetchChangelog()
    expect(authFetch).toHaveBeenCalledWith('/api/changelog')
  })

  it('sends the since and locale parameters when given', async () => {
    vi.mocked(authFetch).mockResolvedValue(jsonResponse({ content: '# Journal des modifications' }))
    await fetchChangelog('3.2.0', 'fr')
    expect(authFetch).toHaveBeenCalledWith('/api/changelog?since=3.2.0&locale=fr')
  })
})

describe('changelogResource', () => {
  it('keys the cache by since and locale so the two languages never collide', () => {
    expect(changelogResource.keyOf('3.2.0', 'fr')).not.toBe(changelogResource.keyOf('3.2.0', 'en'))
    expect(changelogResource.keyOf()).toBe('changelog::')
  })
})
