import { realpath } from 'node:fs/promises'
import { basename, join, normalize, resolve, sep } from 'node:path'
import { homedir } from 'node:os'
import { getSetting, setSetting } from '../db/settings.js'
import {
  DEFAULT_WHITELIST_REJECTION_MESSAGE,
  WHITELIST_SETTING_KEYS,
  whitelistSettingKey,
} from '../../shared/danger-levels.js'
import type { PluginPathAccessDecision } from '../../plugin/index.js'

/**
 * Expands a leading tilde `~` to the user's home directory.
 */
export function expandTilde(pathStr: string): string {
  if (pathStr === '~') return homedir()
  if (pathStr.startsWith('~/') || pathStr.startsWith('~\\')) {
    return resolve(homedir(), pathStr.slice(2))
  }
  return pathStr
}

/**
 * Canonicalize a path the same way the sandbox check does: follow symlinks when
 * the path exists, otherwise canonicalize the nearest existing ancestor so the
 * missing segments stay comparable (macOS maps `/tmp` and `/etc` through
 * `/private`).
 */
async function canonicalize(path: string): Promise<string> {
  const absolutePath = normalize(resolve(path))
  try {
    return normalize(await realpath(absolutePath))
  } catch {
    const missing: string[] = []
    let current = absolutePath
    while (true) {
      try {
        const canonicalParent = await realpath(current)
        return normalize(join(canonicalParent, ...missing.reverse()))
      } catch {
        const parent = resolve(current, '..')
        if (parent === current) return absolutePath
        missing.push(basename(current))
        current = parent
      }
    }
  }
}

/**
 * Checks if targetPath is covered by allowedPath (exact match or subdirectory).
 */
export function isPathCovered(targetPath: string, allowedPath: string): boolean {
  const normTarget = normalize(resolve(targetPath))
  const normAllowed = normalize(resolve(allowedPath))

  if (normTarget === normAllowed) return true

  const prefix = normAllowed.endsWith(sep) ? normAllowed : normAllowed + sep
  return normTarget.startsWith(prefix)
}

/**
 * Parse the configured whitelist entries: one path per line, `#` comments and
 * blank lines ignored, leading `~` expanded.
 */
export function parseAllowedEntries(rawPaths: string): string[] {
  return rawPaths
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && !line.startsWith('#'))
    .map(expandTilde)
}

/** Read a whitelist setting: project value first, then global fallback. */
function readSetting(key: string, projectId?: string): string {
  const scoped = projectId ? getSetting(whitelistSettingKey(key, projectId)) : null
  if (scoped) return parseStoredString(scoped)
  const global = getSetting(whitelistSettingKey(key))
  return global ? parseStoredString(global) : ''
}

function parseStoredString(stored: string): string {
  try {
    const parsed = JSON.parse(stored) as unknown
    return typeof parsed === 'string' ? parsed : ''
  } catch {
    return stored
  }
}

/**
 * Write a whitelist setting, scoped to a project when one is given.
 * Values are stored JSON-encoded like every other `setSetting` value.
 */
export function writeWhitelistSetting(key: string, value: string, projectId?: string): void {
  setSetting(whitelistSettingKey(key, projectId), JSON.stringify(value))
}

export function getWhitelistPaths(projectId?: string): string {
  return readSetting(WHITELIST_SETTING_KEYS.paths, projectId)
}

export function getWhitelistRejectionMessage(projectId?: string): string {
  const custom = readSetting(WHITELIST_SETTING_KEYS.rejectionMessage, projectId).trim()
  return custom || DEFAULT_WHITELIST_REJECTION_MESSAGE
}

/**
 * Every requested path must be covered by at least one whitelist entry.
 * Both sides are canonicalized so symlinked or aliased roots still match.
 */
async function areAllPathsWhitelisted(paths: string[], allowedEntries: string[]): Promise<boolean> {
  if (allowedEntries.length === 0) return false
  const canonicalAllowed = await Promise.all(allowedEntries.map(canonicalize))
  const canonicalRequested = await Promise.all(paths.map(canonicalize))
  return canonicalRequested.every((requested) => canonicalAllowed.some((allowed) => isPathCovered(requested, allowed)))
}

/**
 * Evaluate the built-in whitelist danger levels against the paths that the
 * sandbox check flagged. Returns `undefined` when the danger level is not one
 * of the built-in whitelist levels, so plugin-provided levels can take over.
 */
export async function evaluateWhitelistPathAccess(
  dangerLevelId: string,
  paths: string[],
  projectId?: string,
): Promise<PluginPathAccessDecision | undefined> {
  if (dangerLevelId !== 'whitelist' && dangerLevelId !== 'whitelist_only') return undefined

  const allowedEntries = parseAllowedEntries(getWhitelistPaths(projectId))
  if (await areAllPathsWhitelisted(paths, allowedEntries)) return { action: 'allow' }

  if (dangerLevelId === 'whitelist') return { action: 'ask' }
  return { action: 'deny', message: getWhitelistRejectionMessage(projectId) }
}
