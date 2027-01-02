import { spawn } from 'node:child_process'
import { access, chmod, copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join } from 'node:path'

function runFile(command: string, args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: 'ignore', windowsHide: true })
    child.on('error', reject)
    child.on('close', (code) => {
      if (code === 0) resolve()
      else reject(new Error(`${command} exited with code ${String(code)}`))
    })
  })
}

export const OPENFOX_DESKTOP_REPO = 'JamesDAdams/openfox-desktop'

export interface DesktopReleaseAsset {
  name: string
  browser_download_url: string
}

export interface DesktopReleaseInfo {
  tag: string
  version: string
  assets: DesktopReleaseAsset[]
}

export interface DesktopInstallResult {
  success: true
  version: string
  assetName: string
  installedPath: string
  launched: boolean
}

export function pickDesktopReleaseAsset(
  assets: DesktopReleaseAsset[],
  platform: NodeJS.Platform = process.platform,
  arch: string = process.arch,
): DesktopReleaseAsset | null {
  const usable = assets.filter((a) => a.name && a.browser_download_url && !a.name.endsWith('.blockmap'))
  const isArm = arch === 'arm64'
  const matchesArch = (name: string) => {
    const lower = name.toLowerCase()
    if (isArm) return lower.includes('arm64') || lower.includes('aarch64')
    return lower.includes('x64') || lower.includes('x86_64') || lower.includes('amd64')
  }
  const hasExplicitOtherArch = (name: string) => {
    const lower = name.toLowerCase()
    if (isArm) return lower.includes('x64') || lower.includes('x86_64') || lower.includes('amd64')
    return lower.includes('arm64') || lower.includes('aarch64')
  }

  if (platform === 'darwin') {
    const dmgs = usable.filter((a) => a.name.toLowerCase().endsWith('.dmg'))
    const zips = usable.filter((a) => a.name.toLowerCase().endsWith('.zip'))
    return (
      dmgs.find((a) => matchesArch(a.name)) ??
      dmgs.find((a) => !hasExplicitOtherArch(a.name)) ??
      zips.find((a) => matchesArch(a.name)) ??
      zips.find((a) => !hasExplicitOtherArch(a.name)) ??
      null
    )
  }

  if (platform === 'win32') {
    const exes = usable.filter((a) => a.name.toLowerCase().endsWith('.exe'))
    return exes.find((a) => matchesArch(a.name)) ?? exes.find((a) => !hasExplicitOtherArch(a.name)) ?? null
  }

  if (platform === 'linux') {
    const appImages = usable.filter((a) => a.name.toLowerCase().endsWith('.appimage'))
    const debs = usable.filter((a) => a.name.toLowerCase().endsWith('.deb'))
    return (
      appImages.find((a) => matchesArch(a.name)) ??
      appImages.find((a) => !hasExplicitOtherArch(a.name)) ??
      debs.find((a) => matchesArch(a.name)) ??
      debs.find((a) => !hasExplicitOtherArch(a.name)) ??
      null
    )
  }

  return null
}

export function getManifestFilename(platform: NodeJS.Platform = process.platform): string | null {
  if (platform === 'darwin') return 'latest-mac.yml'
  if (platform === 'win32') return 'latest.yml'
  if (platform === 'linux') return 'latest-linux.yml'
  return null
}

/** Parse electron-builder's `latest-*.yml` manifest into release version and download assets. */
export function parseElectronBuilderManifest(
  yamlText: string,
  repo: string = OPENFOX_DESKTOP_REPO,
): DesktopReleaseInfo | null {
  const versionMatch = /^version:\s*['"]?([^\s'"]+)['"]?\s*$/m.exec(yamlText)
  const version = versionMatch?.[1]?.trim()
  if (!version) return null

  const names = new Set<string>()
  for (const match of yamlText.matchAll(/^\s*-\s*url:\s*['"]?([^\s'"]+)['"]?\s*$/gm)) {
    const file = match[1]?.trim()
    if (file) names.add(file)
  }
  const pathMatch = /^path:\s*['"]?([^\s'"]+)['"]?\s*$/m.exec(yamlText)
  if (pathMatch?.[1]?.trim()) names.add(pathMatch[1].trim())

  if (names.size === 0) return null
  const tag = version.startsWith('v') ? version : `v${version}`
  const cleanVersion = version.replace(/^v/, '')
  return {
    tag,
    version: cleanVersion,
    assets: [...names].map((name) => ({
      name,
      browser_download_url: `https://github.com/${repo}/releases/download/${tag}/${name}`,
    })),
  }
}

export async function fetchLatestDesktopRelease(
  repo: string = OPENFOX_DESKTOP_REPO,
  fetchImpl: typeof fetch = fetch,
  env: NodeJS.ProcessEnv = process.env,
  platform: NodeJS.Platform = process.platform,
): Promise<DesktopReleaseInfo> {
  // Prefer electron-builder's release manifest on GitHub Releases CDN first:
  // unlike api.github.com it is not subject to the 60 req/hr unauthenticated rate limit.
  const manifestName = getManifestFilename(platform)
  if (manifestName) {
    try {
      const manifestRes = await fetchImpl(`https://github.com/${repo}/releases/latest/download/${manifestName}`, {
        headers: { 'User-Agent': 'openfox-desktop-installer' },
        signal: AbortSignal.timeout(15_000),
        redirect: 'follow',
      })
      if (manifestRes.ok) {
        const parsed = parseElectronBuilderManifest(await manifestRes.text(), repo)
        if (parsed) return parsed
      }
    } catch {
      // Fall through to GitHub REST API.
    }
  }

  const token = env['GITHUB_TOKEN'] ?? env['GH_TOKEN']
  const headers: Record<string, string> = {
    Accept: 'application/vnd.github+json',
    'User-Agent': 'openfox-desktop-installer',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
  }

  const res = await fetchImpl(`https://api.github.com/repos/${repo}/releases/latest`, {
    headers,
    signal: AbortSignal.timeout(15_000),
  })
  if (!res.ok) {
    throw new Error(`Failed to fetch latest openfox-desktop release (HTTP ${res.status})`)
  }
  const data = (await res.json()) as {
    tag_name?: unknown
    assets?: Array<{ name?: unknown; browser_download_url?: unknown }>
  }
  const tag = typeof data.tag_name === 'string' ? data.tag_name.trim() : ''
  const assets = Array.isArray(data.assets)
    ? data.assets
        .filter(
          (item): item is { name: string; browser_download_url: string } =>
            typeof item?.name === 'string' && typeof item?.browser_download_url === 'string',
        )
        .map((item) => ({ name: item.name, browser_download_url: item.browser_download_url }))
    : []

  if (!tag || assets.length === 0) {
    throw new Error('No downloadable openfox-desktop release assets found yet')
  }

  return {
    tag,
    version: tag.replace(/^v/, ''),
    assets,
  }
}

async function downloadToFile(url: string, destPath: string, fetchImpl: typeof fetch): Promise<void> {
  const res = await fetchImpl(url, {
    headers: { 'User-Agent': 'openfox-desktop-installer' },
    signal: AbortSignal.timeout(180_000),
    redirect: 'follow',
  })
  if (!res.ok) {
    throw new Error(`Failed to download installer (HTTP ${res.status})`)
  }
  const bytes = Buffer.from(await res.arrayBuffer())
  await writeFile(destPath, bytes)
}

async function installMacAppFromDir(sourceDir: string): Promise<string> {
  const entries = await readdir(sourceDir)
  const appName = entries.find((entry) => entry.endsWith('.app'))
  if (!appName) {
    throw new Error('No .app bundle found inside the downloaded installer')
  }
  const srcApp = join(sourceDir, appName)
  const candidates = [join('/Applications', appName), join(homedir(), 'Applications', appName)]

  let lastError: unknown
  for (const targetApp of candidates) {
    try {
      await mkdir(join(targetApp, '..'), { recursive: true })
      await rm(targetApp, { recursive: true, force: true })
      await runFile('ditto', [srcApp, targetApp])
      await runFile('xattr', ['-dr', 'com.apple.quarantine', targetApp]).catch(() => undefined)
      return targetApp
    } catch (err) {
      lastError = err
    }
  }
  throw lastError instanceof Error ? lastError : new Error('Failed to copy OpenFox.app to Applications')
}

export interface DesktopInstalledInfo {
  installed: boolean
  path?: string
  version?: string
}

async function pathExists(filePath: string): Promise<boolean> {
  try {
    await access(filePath)
    return true
  } catch {
    return false
  }
}

export async function readMacAppVersion(appPath: string): Promise<string | undefined> {
  try {
    const plist = await readFile(join(appPath, 'Contents', 'Info.plist'), 'utf-8')
    const match = /<key>CFBundleShortVersionString<\/key>\s*<string>([^<]+)<\/string>/.exec(plist)
    return match?.[1]?.trim() || undefined
  } catch {
    return undefined
  }
}

export function getDesktopInstallCandidates(
  platform: NodeJS.Platform = process.platform,
  env: NodeJS.ProcessEnv = process.env,
  home: string = homedir(),
): string[] {
  if (platform === 'darwin') {
    return [join('/Applications', 'OpenFox.app'), join(home, 'Applications', 'OpenFox.app')]
  }
  if (platform === 'win32') {
    const candidates: string[] = []
    if (env['LOCALAPPDATA']) candidates.push(join(env['LOCALAPPDATA'], 'Programs', 'OpenFox', 'OpenFox.exe'))
    if (env['ProgramFiles']) candidates.push(join(env['ProgramFiles'], 'OpenFox', 'OpenFox.exe'))
    return candidates
  }
  if (platform === 'linux') {
    return [join(home, '.local', 'bin', 'OpenFox.AppImage'), '/opt/OpenFox/openfox-desktop', '/usr/bin/openfox-desktop']
  }
  return []
}

export async function detectInstalledDesktopApp(options?: {
  platform?: NodeJS.Platform
  env?: NodeJS.ProcessEnv
  home?: string
  existsImpl?: (path: string) => Promise<boolean>
}): Promise<DesktopInstalledInfo> {
  const platform = options?.platform ?? process.platform
  const exists = options?.existsImpl ?? pathExists
  const candidates = getDesktopInstallCandidates(platform, options?.env, options?.home)

  for (const candidate of candidates) {
    if (await exists(candidate)) {
      const version = platform === 'darwin' ? await readMacAppVersion(candidate) : undefined
      return { installed: true, path: candidate, ...(version ? { version } : {}) }
    }
  }
  return { installed: false }
}

export function launchDesktopApp(appPath: string, platform: NodeJS.Platform = process.platform): void {
  if (platform === 'darwin') {
    spawn('open', ['-a', appPath], { detached: true, stdio: 'ignore' }).unref()
    return
  }
  spawn(appPath, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
}

export async function installDesktopApp(options?: {
  repo?: string
  platform?: NodeJS.Platform
  arch?: string
  fetchImpl?: typeof fetch
  env?: NodeJS.ProcessEnv
}): Promise<DesktopInstallResult> {
  const platform = options?.platform ?? process.platform
  const arch = options?.arch ?? process.arch
  const fetchImpl = options?.fetchImpl ?? fetch
  const release = await fetchLatestDesktopRelease(options?.repo, fetchImpl, options?.env, platform)
  const asset = pickDesktopReleaseAsset(release.assets, platform, arch)

  if (!asset) {
    throw new Error(`No openfox-desktop installer available for ${platform}/${arch} in ${release.tag}`)
  }

  const workDir = await mkdtemp(join(tmpdir(), 'openfox-desktop-'))
  const installerPath = join(workDir, asset.name)
  let cleanupWorkDir = true

  try {
    await downloadToFile(asset.browser_download_url, installerPath, fetchImpl)

    if (platform === 'darwin') {
      let installedPath: string
      if (asset.name.toLowerCase().endsWith('.dmg')) {
        const mountDir = join(workDir, 'mount')
        await mkdir(mountDir, { recursive: true })
        await runFile('hdiutil', ['attach', installerPath, '-nobrowse', '-readonly', '-mountpoint', mountDir])
        try {
          installedPath = await installMacAppFromDir(mountDir)
        } finally {
          await runFile('hdiutil', ['detach', mountDir, '-quiet']).catch(() => undefined)
        }
      } else {
        const extractDir = join(workDir, 'extract')
        await mkdir(extractDir, { recursive: true })
        await runFile('ditto', ['-x', '-k', installerPath, extractDir])
        installedPath = await installMacAppFromDir(extractDir)
      }

      spawn('open', ['-a', installedPath], { detached: true, stdio: 'ignore' }).unref()
      return {
        success: true,
        version: release.version,
        assetName: asset.name,
        installedPath,
        launched: true,
      }
    }

    if (platform === 'win32') {
      cleanupWorkDir = false
      spawn(installerPath, [], { detached: true, stdio: 'ignore', windowsHide: false }).unref()
      return {
        success: true,
        version: release.version,
        assetName: asset.name,
        installedPath: installerPath,
        launched: true,
      }
    }

    if (platform === 'linux') {
      if (asset.name.toLowerCase().endsWith('.appimage')) {
        const binDir = join(homedir(), '.local', 'bin')
        await mkdir(binDir, { recursive: true })
        const targetPath = join(binDir, 'OpenFox.AppImage')
        await copyFile(installerPath, targetPath)
        await chmod(targetPath, 0o755)
        spawn(targetPath, [], { detached: true, stdio: 'ignore' }).unref()
        return {
          success: true,
          version: release.version,
          assetName: asset.name,
          installedPath: targetPath,
          launched: true,
        }
      }

      cleanupWorkDir = false
      spawn('xdg-open', [installerPath], { detached: true, stdio: 'ignore' }).unref()
      return {
        success: true,
        version: release.version,
        assetName: asset.name,
        installedPath: installerPath,
        launched: true,
      }
    }

    throw new Error(`Unsupported platform: ${platform}`)
  } finally {
    if (cleanupWorkDir) {
      await rm(workDir, { recursive: true, force: true }).catch(() => undefined)
    }
  }
}
