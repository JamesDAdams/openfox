import { Router } from 'express'
import type { Request, Response } from 'express'
import { spawn } from 'node:child_process'
import { VERSION } from '../../constants.js'
import { logger } from '../utils/logger.js'
import { serverT } from '../i18n.js'
import { getSetting, SETTINGS_KEYS } from '../db/settings.js'
import { buildProxyEnv } from '../utils/shell.js'
import type { DatabaseRouteOptions } from '../types/route-options.js'
import { isServiceMode, triggerRestart } from '../utils/self-restart.js'
import { detectInstalledDesktopApp, installDesktopApp, launchDesktopApp } from '../utils/desktop-installer.js'
import {
  fetchLatestGithubTag,
  getBranchForChannel,
  getNpmVersionTarget,
  getOpenFoxDistribution,
  normalizeUpdateRegistry,
  parseRemoteUrls,
  pickRemoteForRepository,
  type UpdateRegistry,
} from '../utils/distribution.js'

export type UpdateChannel = 'stable' | 'pre-release' | 'dev'

export interface AutoUpdateRoutesOptions extends DatabaseRouteOptions {
  /** How long the POST waits for the updater before answering "still running" (tests shorten it). */
  updateTimeoutMs?: number | undefined
}

let updateInProgress = false
let desktopInstallInProgress = false

const CACHE_TTL_MS = 60 * 60 * 1000

interface VersionCache {
  data: {
    current: string
    latest: string
    isUpdateAvailable: boolean
    isService: boolean
    channel: string
    registry: UpdateRegistry
  } | null
  timestamp: number
}

const versionCache: VersionCache = {
  data: null,
  timestamp: 0,
}

export function resetUpdateInProgress(): void {
  updateInProgress = false
}

export function resetVersionCache(): void {
  versionCache.data = null
  versionCache.timestamp = 0
}

const UPDATE_TIMEOUT = 120_000

async function checkAuth(req: Request, opts: AutoUpdateRoutesOptions): Promise<boolean> {
  if (opts.requireAuth) {
    const authorized = await opts.requireAuth(req)
    if (!authorized) {
      return false
    }
  }
  return true
}

async function requireAuth(req: Request, res: Response, opts: AutoUpdateRoutesOptions): Promise<boolean> {
  if (await checkAuth(req, opts)) return true
  res.status(401).json({ error: serverT({ en: 'Unauthorized', fr: 'Non autorisé' }) })
  return false
}

function isDevMode(): boolean {
  return process.env['NODE_ENV'] === 'development'
}

export function getEffectiveChannel(requestedChannel?: string): UpdateChannel {
  if (requestedChannel === 'pre-release' || requestedChannel === 'dev' || requestedChannel === 'stable') {
    return requestedChannel
  }
  try {
    const saved = getSetting(SETTINGS_KEYS.UPDATE_CHANNEL)
    if (saved === 'pre-release' || saved === 'dev') return saved
  } catch (err) {
    void err
  }
  return 'stable'
}

export function getEffectiveRegistry(requestedRegistry?: string): UpdateRegistry {
  if (requestedRegistry === 'github' || requestedRegistry === 'npm') {
    return requestedRegistry
  }
  try {
    return normalizeUpdateRegistry(getSetting(SETTINGS_KEYS.UPDATE_REGISTRY))
  } catch (err) {
    void err
  }
  return 'npm'
}

/** Name of the remote tracking the distribution repository, per `git remote -v`. */
async function getRemote(): Promise<string> {
  const repository = getOpenFoxDistribution().repository
  return new Promise<string>((resolve) => {
    const child = spawn('git', ['remote', '-v'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
    })
    let output = ''
    child.stdout?.on('data', (data) => {
      output += data.toString()
    })
    child.on('close', () => resolve(pickRemoteForRepository(parseRemoteUrls(output), repository)))
    child.on('error', () => resolve('origin'))
  })
}

/** `npm view <target> version`, or null when npm cannot answer. */
async function viewNpmVersion(target: string): Promise<string | null> {
  const proxyEnv = await buildProxyEnv()
  return new Promise<string | null>((resolve) => {
    const win = process.platform === 'win32'
    const child = spawn(win ? `npm view ${target} version` : 'npm', win ? [] : ['view', target, 'version'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      shell: win,
      windowsHide: true,
      env: { ...process.env, ...proxyEnv },
    })
    let stdout = ''
    child.stdout?.on('data', (d) => {
      stdout += d.toString()
    })
    child.on('close', (code) => resolve(code === 0 && stdout.trim() ? stdout.trim() : null))
    child.on('error', () => resolve(null))
  })
}

async function getLatestBranchVersion(branch: string): Promise<string> {
  const remote = await getRemote()
  const proxyEnv = await buildProxyEnv()

  return new Promise<string>((resolve) => {
    const fetchChild = spawn('git', ['fetch', remote, branch, '--no-tags'], {
      stdio: ['ignore', 'pipe', 'pipe'],
      windowsHide: true,
      env: { ...process.env, ...proxyEnv },
    })

    fetchChild.on('error', (err) => {
      logger.error('[auto-update] Git fetch error', { error: err.message, branch })
      resolve('unknown')
    })

    fetchChild.on('close', (code) => {
      if (code !== 0) {
        logger.warn(`[auto-update] Git fetch failed for ${branch}, trying local tags...`)
      }

      const tagChild = spawn('git', ['describe', '--tags', '--abbrev=0', `${remote}/${branch}`], {
        stdio: ['ignore', 'pipe', 'pipe'],
        windowsHide: true,
      })

      let tagOutput = ''
      tagChild.stdout?.on('data', (data) => {
        tagOutput += data.toString()
      })

      tagChild.on('close', (tagCode) => {
        if (tagCode === 0 && tagOutput.trim()) {
          resolve(tagOutput.trim())
        } else {
          const revChild = spawn('git', ['rev-parse', '--short', `${remote}/${branch}`], {
            stdio: ['ignore', 'pipe', 'pipe'],
            windowsHide: true,
          })
          let revOutput = ''
          revChild.stdout?.on('data', (data) => {
            revOutput += data.toString()
          })
          revChild.on('close', (revCode) => {
            if (revCode === 0 && revOutput.trim()) {
              resolve(revOutput.trim())
            } else {
              const fallbackChild = spawn('git', ['describe', '--tags', '--abbrev=0', branch], {
                stdio: ['ignore', 'pipe', 'pipe'],
                windowsHide: true,
              })
              let fallbackOutput = ''
              fallbackChild.stdout?.on('data', (data) => {
                fallbackOutput += data.toString()
              })
              fallbackChild.on('close', (fallbackCode) => {
                if (fallbackCode === 0 && fallbackOutput.trim()) {
                  resolve(fallbackOutput.trim())
                } else {
                  logger.warn(`[auto-update] No tags found on ${branch} branch`)
                  resolve('unknown')
                }
              })
              fallbackChild.on('error', () => resolve('unknown'))
            }
          })
          revChild.on('error', () => resolve('unknown'))
        }
      })

      tagChild.on('error', (err) => {
        logger.error('[auto-update] Git tag error', { error: err.message, branch })
        resolve('unknown')
      })
    })
  })
}

export interface VersionCheckResult {
  current: string
  latest: string
  isUpdateAvailable: boolean
  channel: string
  registry: UpdateRegistry
}

/**
 * Resolve the latest published version for a channel and whether it is newer
 * than the running build. Shared by the HTTP route and the periodic update
 * checker. Uses (and refreshes) the 1h version cache unless `forceRefresh`.
 */
export async function checkForUpdateVersion(
  channelInput?: string,
  forceRefresh = false,
  registryInput?: string,
): Promise<VersionCheckResult> {
  const isDev = isDevMode()
  const current = VERSION
  const channel = getEffectiveChannel(channelInput)
  const registry = getEffectiveRegistry(registryInput)

  if (
    !forceRefresh &&
    versionCache.data &&
    versionCache.data.channel === channel &&
    versionCache.data.registry === registry &&
    Date.now() - versionCache.timestamp < CACHE_TTL_MS
  ) {
    const { current: cachedCurrent, latest, isUpdateAvailable } = versionCache.data
    return { current: cachedCurrent, latest, isUpdateAvailable, channel, registry }
  }

  let latest: string
  try {
    const distribution = getOpenFoxDistribution()
    const branchForChannel = getBranchForChannel(channel, distribution)
    const npmTarget = getNpmVersionTarget(channel, distribution)

    if (branchForChannel) {
      let fromBranch = await getLatestBranchVersion(branchForChannel)
      if (fromBranch === 'unknown' && registry === 'npm' && npmTarget !== distribution.package) {
        const fromNpm = await viewNpmVersion(npmTarget)
        if (fromNpm) fromBranch = fromNpm
      }
      latest = fromBranch
    } else if (registry === 'github') {
      const tag = await fetchLatestGithubTag(distribution.repository)
      latest = tag?.version ?? 'unknown'
    } else {
      latest = isDev
        ? await getLatestBranchVersion(distribution.branches.dev)
        : (await viewNpmVersion(distribution.package)) || 'unknown'
    }
  } catch (err) {
    logger.error('[auto-update] Error in version check', { error: err instanceof Error ? err.message : String(err) })
    // A failed check must never report the installed version as the latest
    // one: the UI would show "latest = current" and look up to date.
    return { current, latest: 'unknown', isUpdateAvailable: false, channel, registry }
  }

  const currentVersion = isDev ? current.replace(/-dev$/, '') : current
  const latestVersion = latest.replace(/^v/, '')
  const isUpdateAvailable = latestVersion !== 'unknown' && currentVersion !== latestVersion

  versionCache.data = {
    current,
    latest: latestVersion,
    isUpdateAvailable,
    isService: isServiceMode(),
    channel,
    registry,
  }
  versionCache.timestamp = Date.now()

  return { current, latest: latestVersion, isUpdateAvailable, channel, registry }
}

export function createAutoUpdateRoutes(options: AutoUpdateRoutesOptions = {}): Router {
  const router = Router()

  router.get('/check', async (req, res) => {
    const isService = isServiceMode()
    const forceRefresh = req.query['force'] === 'true'
    const result = await checkForUpdateVersion(
      typeof req.query['channel'] === 'string' ? req.query['channel'] : undefined,
      forceRefresh,
      typeof req.query['registry'] === 'string' ? req.query['registry'] : undefined,
    )
    res.json({ ...result, isService })
  })

  router.post('/', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return

    if (updateInProgress) {
      res
        .status(409)
        .json({ error: serverT({ en: 'Update already in progress', fr: 'Une mise à jour est déjà en cours' }) })
      return
    }

    updateInProgress = true
    // Cleared when the updater actually exits, not when this HTTP request
    // answers: a background install that outlives the request must keep the
    // lock, otherwise a second click starts a concurrent `npm install -g` and
    // wrecks the global package.
    let releaseLock = true

    try {
      const channel = getEffectiveChannel(typeof req.body?.channel === 'string' ? req.body.channel : undefined)
      const registry = getEffectiveRegistry(typeof req.body?.registry === 'string' ? req.body.registry : undefined)

      const isService = isServiceMode()
      // The CLI creates the pre-update backup itself; creating one here too
      // would double the backup history for every UI update.
      const cmdParts = ['openfox', 'update']
      if (channel && channel !== 'stable') cmdParts.push('--channel', channel)
      if (registry === 'github') cmdParts.push('--registry', 'github')
      const updateCommand = cmdParts.join(' ')
      const child = spawn(updateCommand, {
        stdio: ['ignore', 'pipe', 'pipe'],
        shell: true,
        windowsHide: true,
        env: { ...process.env, ...(await buildProxyEnv()) },
      })

      let stdout = ''
      let stderr = ''
      child.stdout?.on('data', (data) => {
        stdout += data.toString()
      })
      child.stderr?.on('data', (data) => {
        stderr += data.toString()
      })

      // Never kill the updater: `npm install -g` swaps the global package in
      // place, and a SIGTERM mid-swap leaves it half-written (missing dist/,
      // dangling bin symlink) so `openfox` no longer starts. A timeout instead
      // stops waiting for the CLI and answers "still running", while the child
      // finishes on its own and restarts the server when it exits.
      const exitCode = await new Promise<number | null>((resolve) => {
        const timer = setTimeout(() => resolve(null), options.updateTimeoutMs ?? UPDATE_TIMEOUT)
        child.on('close', (code) => {
          clearTimeout(timer)
          resolve(code ?? 1)
        })
        child.on('error', () => {
          clearTimeout(timer)
          resolve(1)
        })
      })

      if (exitCode === null) {
        // The update keeps running in the background; restart when it is done.
        releaseLock = false
        child.on('close', (code) => {
          updateInProgress = false
          if (code === 0) setTimeout(triggerRestart, 300)
        })
        child.on('error', () => {
          updateInProgress = false
        })
        res.json({ success: true, running: true, version: VERSION, isService, channel })
      } else if (exitCode === 0) {
        const versionMatch = stdout.match(/(?:Updated|Mis à jour) ?: ([\d.]+)/)
        const version = versionMatch?.[1] ?? VERSION
        // The new build only loads on restart; the server restarts itself once
        // the response is out (or if the client closed early), and the UI's
        // /check poll reloads the page when the new version answers.
        let scheduled = false
        const scheduleRestart = () => {
          if (scheduled) return
          scheduled = true
          setTimeout(triggerRestart, 300)
        }
        res.once('finish', scheduleRestart)
        res.once('close', scheduleRestart)
        res.json({ success: true, version, isService, channel })
      } else {
        const error = stderr || stdout || serverT({ en: 'Update failed', fr: 'Échec de la mise à jour' })
        res.json({ success: false, error, isService, channel })
      }
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : serverT({ en: 'Update failed to start', fr: 'Échec du démarrage de la mise à jour' }),
      })
    } finally {
      if (releaseLock) updateInProgress = false
    }
  })

  router.get('/desktop-status', async (_req, res) => {
    const info = await detectInstalledDesktopApp()
    res.json(info)
  })

  router.post('/launch-desktop', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return

    const info = await detectInstalledDesktopApp()
    if (!info.installed || !info.path) {
      res.status(404).json({
        success: false,
        error: serverT({ en: 'OpenFox Desktop is not installed', fr: 'OpenFox Desktop n’est pas installé' }),
      })
      return
    }
    try {
      launchDesktopApp(info.path)
      res.json({ success: true, path: info.path })
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : serverT({ en: 'Failed to launch OpenFox Desktop', fr: 'Échec du lancement d’OpenFox Desktop' })
      res.status(500).json({ success: false, error: message })
    }
  })

  router.post('/install-desktop', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return

    if (desktopInstallInProgress) {
      res.status(409).json({
        error: serverT({
          en: 'OpenFox Desktop installation already in progress',
          fr: 'L’installation d’OpenFox Desktop est déjà en cours',
        }),
      })
      return
    }

    desktopInstallInProgress = true
    try {
      const result = await installDesktopApp()
      res.json(result)
    } catch (err) {
      const message =
        err instanceof Error
          ? err.message
          : serverT({
              en: 'Failed to install OpenFox Desktop',
              fr: 'Échec de l’installation d’OpenFox Desktop',
            })
      logger.error('[auto-update] Failed to install openfox-desktop', { error: message })
      res.status(500).json({ success: false, error: message })
    } finally {
      desktopInstallInProgress = false
    }
  })

  router.post('/restart', async (req, res) => {
    if (!(await requireAuth(req, res, options))) return

    try {
      triggerRestart()
      res.json({ success: true })
    } catch (err) {
      res.status(500).json({
        error:
          err instanceof Error
            ? err.message
            : serverT({ en: 'Failed to trigger restart', fr: 'Échec du déclenchement du redémarrage' }),
      })
    }
  })

  return router
}
