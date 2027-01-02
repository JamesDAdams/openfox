import { describe, expect, it, vi } from 'vitest'
import {
  detectInstalledDesktopApp,
  fetchLatestDesktopRelease,
  getDesktopInstallCandidates,
  parseElectronBuilderManifest,
  pickDesktopReleaseAsset,
} from './desktop-installer.js'

const SAMPLE_ASSETS = [
  { name: 'OpenFox-0.1.0-arm64.dmg', browser_download_url: 'https://example.com/arm64.dmg' },
  { name: 'OpenFox-0.1.0-arm64.dmg.blockmap', browser_download_url: 'https://example.com/arm64.dmg.blockmap' },
  { name: 'OpenFox-0.1.0-x64.dmg', browser_download_url: 'https://example.com/x64.dmg' },
  { name: 'OpenFox-0.1.0-arm64-mac.zip', browser_download_url: 'https://example.com/arm64.zip' },
  { name: 'OpenFox-Setup-0.1.0.exe', browser_download_url: 'https://example.com/setup.exe' },
  { name: 'OpenFox-0.1.0.AppImage', browser_download_url: 'https://example.com/openfox.AppImage' },
  { name: 'openfox-desktop_0.1.0_amd64.deb', browser_download_url: 'https://example.com/openfox.deb' },
]

describe('pickDesktopReleaseAsset', () => {
  it('picks matching arm64 dmg on macOS arm64', () => {
    expect(pickDesktopReleaseAsset(SAMPLE_ASSETS, 'darwin', 'arm64')?.name).toBe('OpenFox-0.1.0-arm64.dmg')
  })

  it('picks matching x64 dmg on macOS x64', () => {
    expect(pickDesktopReleaseAsset(SAMPLE_ASSETS, 'darwin', 'x64')?.name).toBe('OpenFox-0.1.0-x64.dmg')
  })

  it('picks exe installer on Windows', () => {
    expect(pickDesktopReleaseAsset(SAMPLE_ASSETS, 'win32', 'x64')?.name).toBe('OpenFox-Setup-0.1.0.exe')
  })

  it('prefers AppImage over deb on Linux', () => {
    expect(pickDesktopReleaseAsset(SAMPLE_ASSETS, 'linux', 'x64')?.name).toBe('OpenFox-0.1.0.AppImage')
  })

  it('ignores blockmaps and falls back to deb when no AppImage exists', () => {
    const assets = SAMPLE_ASSETS.filter((a) => !a.name.endsWith('.AppImage'))
    expect(pickDesktopReleaseAsset(assets, 'linux', 'x64')?.name).toBe('openfox-desktop_0.1.0_amd64.deb')
  })
})

describe('fetchLatestDesktopRelease', () => {
  it('parses electron-builder latest-mac.yml manifest directly without hitting API', async () => {
    const manifest = `version: 0.1.1
files:
  - url: OpenFox-0.1.1-arm64.dmg
    sha512: abc
  - url: OpenFox-0.1.1.dmg
    sha512: def
path: OpenFox-0.1.1-arm64-mac.zip
`
    const parsed = parseElectronBuilderManifest(manifest, 'JamesDAdams/openfox-desktop')
    expect(parsed?.version).toBe('0.1.1')
    expect(parsed?.assets.map((a) => a.name)).toContain('OpenFox-0.1.1-arm64.dmg')

    const fetchMock = vi.fn().mockResolvedValueOnce({
      ok: true,
      text: async () => manifest,
    }) as unknown as typeof fetch

    const release = await fetchLatestDesktopRelease('JamesDAdams/openfox-desktop', fetchMock, {}, 'darwin')
    expect(release.tag).toBe('v0.1.1')
    expect(release.assets[0]?.browser_download_url).toBe(
      'https://github.com/JamesDAdams/openfox-desktop/releases/download/v0.1.1/OpenFox-0.1.1-arm64.dmg',
    )
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })

  it('falls back to GitHub API when manifest is unavailable', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ tag_name: 'v0.1.0', assets: SAMPLE_ASSETS }),
      }) as unknown as typeof fetch

    const release = await fetchLatestDesktopRelease('JamesDAdams/openfox-desktop', fetchMock, {}, 'darwin')
    expect(release.tag).toBe('v0.1.0')
    expect(release.version).toBe('0.1.0')
    expect(release.assets).toHaveLength(SAMPLE_ASSETS.length)
  })

  it('throws when no release assets exist', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: false, status: 404 })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ tag_name: 'v0.1.0', assets: [] }),
      }) as unknown as typeof fetch

    await expect(fetchLatestDesktopRelease('JamesDAdams/openfox-desktop', fetchMock, {}, 'darwin')).rejects.toThrow(
      /No downloadable openfox-desktop release assets/,
    )
  })
})

describe('detectInstalledDesktopApp', () => {
  it('returns installed path when OpenFox app exists on macOS', async () => {
    const candidates = getDesktopInstallCandidates('darwin', {}, '/Users/alice')
    expect(candidates).toEqual(['/Applications/OpenFox.app', '/Users/alice/Applications/OpenFox.app'])

    const info = await detectInstalledDesktopApp({
      platform: 'darwin',
      home: '/Users/alice',
      existsImpl: async (p) => p === '/Users/alice/Applications/OpenFox.app',
    })
    expect(info.installed).toBe(true)
    expect(info.path).toBe('/Users/alice/Applications/OpenFox.app')
  })

  it('returns installed: false when no candidate exists', async () => {
    const info = await detectInstalledDesktopApp({
      platform: 'linux',
      home: '/home/alice',
      existsImpl: async () => false,
    })
    expect(info).toEqual({ installed: false })
  })
})
