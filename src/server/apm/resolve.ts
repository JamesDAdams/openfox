import type { ApmItemKind, ApmResolution } from '../../shared/apm.js'
import { apmItemKey, normalizeApmId } from '../../shared/apm.js'
import { isApmDeployedPath, type ApmDeployedScope } from './deployed.js'
import { listApmDisabled, listApmResolutions } from './state.js'

export function resolutionKey(kind: ApmItemKind, id: string): string {
  return apmItemKey(kind, id)
}

/** Merged resolutions for a workdir (project overrides global). */
export function readApmResolutionMap(workdir?: string): Record<string, ApmResolution> {
  const global = listApmResolutions('global')
  if (!workdir) return global
  return { ...global, ...listApmResolutions('project', workdir) }
}

export interface ApmItemIdentity {
  id: string
  /** File/dir the item was loaded from, used to tell an APM file from a user file. */
  path?: string | undefined
  apm?: boolean | undefined
}

/** Merged disabled `apmItemKey` set for a workdir (project adds to global). */
export function readApmDisabledSet(workdir?: string): Set<string> {
  const keys = listApmDisabled('global')
  if (workdir) keys.push(...listApmDisabled('project', workdir))
  return new Set(keys)
}

function deployedIdSet(deployed: ApmDeployedScope, kind: Exclude<ApmItemKind, 'mcp'>): Set<string> {
  const key =
    kind === 'skill'
      ? 'skills'
      : kind === 'agent'
        ? 'agents'
        : kind === 'workflow'
          ? 'workflows'
          : kind === 'command'
            ? 'commands'
            : 'scripts'
  return deployed.ids[key]
}

/**
 * Tag APM-owned items, keep one side of every ID conflict, then deduplicate.
 *
 * A file is APM-owned when its path was deployed by APM. A copy whose ID was
 * deployed but whose path is not (e.g. a legacy `.openfox/` copy) is tagged
 * too, unless the user has a real file of their own with that ID — then it is
 * a conflict. Conflicts compare IDs case- and separator-insensitively (`Jira`
 * ≈ `jira`, `git_agent` ≈ `git-agent`). The stored resolution decides the
 * winner; unresolved conflicts keep the existing item so an installation never
 * silently replaces what the user already has.
 */
export function resolveApmItems<T>(
  items: T[],
  kind: Exclude<ApmItemKind, 'mcp'>,
  deployed: ApmDeployedScope,
  resolutions: Record<string, ApmResolution>,
  describe: (item: T) => ApmItemIdentity,
  withApm: (item: T, apm: boolean) => T,
  disabled: Set<string> = new Set(),
): T[] {
  const ids = new Set(Array.from(deployedIdSet(deployed, kind)).map(normalizeApmId))
  const buckets = new Map<string, T[]>()
  for (const item of items) {
    const normalized = normalizeApmId(describe(item).id)
    if (!normalized) continue
    const bucket = buckets.get(normalized) ?? []
    bucket.push(item)
    buckets.set(normalized, bucket)
  }

  const out: T[] = []
  for (const [normalizedId, bucket] of buckets) {
    const pathOwned = bucket.map((item) => isApmDeployedPath(deployed, describe(item).path))
    const idOwned = ids.has(normalizedId)
    const native = bucket.filter((_, index) => !pathOwned[index])
    const apmItems = bucket.filter((_, index) => pathOwned[index])

    let entries: Array<{ item: T; apm: boolean }>
    if (apmItems.length > 0 && native.length > 0) {
      const useApm = resolutions[resolutionKey(kind, normalizedId)] === 'apm'
      entries = (useApm ? apmItems : native).map((item) => ({ item, apm: useApm }))
    } else if (apmItems.length === 0 && native.length > 0 && idOwned) {
      // No APM file on disk, but the ID is APM's: keep the copy, tagged.
      entries = native.map((item) => ({ item, apm: true }))
    } else {
      entries = bucket.map((item, index) => ({ item, apm: pathOwned[index] === true }))
    }

    const byExactId = new Map<string, T>()
    for (const entry of entries) {
      const id = describe(entry.item).id
      if (entry.apm && disabled.has(apmItemKey(kind, id))) continue
      byExactId.set(id, withApm(entry.item, entry.apm))
    }
    out.push(...byExactId.values())
  }
  return out
}
