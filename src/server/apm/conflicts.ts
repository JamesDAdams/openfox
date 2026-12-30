import { readdir, access } from 'node:fs/promises'
import { constants } from 'node:fs'
import { join } from 'node:path'
import type { ApmConflict, ApmItemKind } from '../../shared/apm.js'
import { normalizeApmId } from '../../shared/apm.js'
import { getGlobalConfigDir } from '../../cli/paths.js'
import { getRuntimeConfig } from '../runtime-config.js'
import { readApmDeployedScope } from './deployed.js'
import { readApmResolutionMap, resolutionKey } from './resolve.js'

export interface ApmMcpServerRef {
  name: string
  source?: 'config' | 'apm' | undefined
}

let mcpServersProvider: (() => ApmMcpServerRef[]) | null = null

export function setApmMcpServersProvider(provider: (() => ApmMcpServerRef[]) | null): void {
  mcpServersProvider = provider
}

async function listDirIds(dir: string, suffix: string): Promise<string[]> {
  try {
    await access(dir, constants.R_OK)
    const entries = await readdir(dir, { withFileTypes: true })
    return entries
      .filter((entry) => entry.isDirectory() || entry.name.endsWith(suffix))
      .map((entry) => (entry.isDirectory() ? entry.name : entry.name.slice(0, -suffix.length)))
  } catch {
    return []
  }
}

function configDir(): string | undefined {
  try {
    return getGlobalConfigDir(getRuntimeConfig().mode ?? 'production')
  } catch {
    return undefined
  }
}

/** OpenFox-native items the user already owns (never APM-deployed content). */
async function existingIds(
  kind: ApmItemKind,
  workdir: string | undefined,
): Promise<Array<{ id: string; source: string }>> {
  const dirs: Array<{ dir: string; suffix: string; source: string }> = []
  const root = configDir()
  if (kind === 'skill') {
    if (root) dirs.push({ dir: join(root, 'skills'), suffix: '.skill.md', source: 'global-openfox' })
    if (workdir) dirs.push({ dir: join(workdir, '.openfox', 'skills'), suffix: '.skill.md', source: 'project-openfox' })
  } else if (kind === 'agent') {
    if (root) dirs.push({ dir: join(root, 'agents'), suffix: '.agent.md', source: 'global-openfox' })
    if (workdir) dirs.push({ dir: join(workdir, '.openfox', 'agents'), suffix: '.agent.md', source: 'project-openfox' })
  } else if (kind === 'workflow') {
    if (root) dirs.push({ dir: join(root, 'workflows'), suffix: '.workflow.json', source: 'global-openfox' })
    if (workdir)
      dirs.push({ dir: join(workdir, '.openfox', 'workflows'), suffix: '.workflow.json', source: 'project-openfox' })
  } else if (kind === 'command') {
    if (root) dirs.push({ dir: join(root, 'commands'), suffix: '.command.md', source: 'global-openfox' })
    if (workdir)
      dirs.push({ dir: join(workdir, '.openfox', 'commands'), suffix: '.command.md', source: 'project-openfox' })
  } else if (kind === 'script') {
    if (root) dirs.push({ dir: join(root, 'scripts'), suffix: '.script.md', source: 'global-openfox' })
    if (workdir)
      dirs.push({ dir: join(workdir, '.openfox', 'scripts'), suffix: '.script.md', source: 'project-openfox' })
  }
  const out: Array<{ id: string; source: string }> = []
  for (const entry of dirs) {
    for (const id of await listDirIds(entry.dir, entry.suffix)) out.push({ id, source: entry.source })
  }
  return out
}

/**
 * Conflicts for one APM package: the IDs it deployed that already exist in
 * OpenFox, compared case- and separator-insensitively (`Jira` ≈ `jira`,
 * `git_agent` ≈ `git-agent`). The stored resolution (default: keep the existing
 * item) decides which side wins.
 */
export async function detectApmConflicts(options: {
  skills: string[]
  agents: string[]
  workflows: string[]
  commands?: string[]
  scripts?: string[]
  mcpServers: string[]
  workdir?: string | undefined
}): Promise<ApmConflict[]> {
  const resolutions = readApmResolutionMap(options.workdir)
  const apmByKind: Record<ApmItemKind, string[]> = {
    skill: options.skills,
    agent: options.agents,
    workflow: options.workflows,
    command: options.commands ?? [],
    script: options.scripts ?? [],
    mcp: options.mcpServers,
  }

  const conflicts: ApmConflict[] = []
  for (const kind of ['skill', 'agent', 'workflow', 'command', 'script', 'mcp'] as ApmItemKind[]) {
    const apmIds = new Map(apmByKind[kind].map((id) => [normalizeApmId(id), id]))
    if (apmIds.size === 0) continue
    const existing =
      kind === 'mcp'
        ? (mcpServersProvider?.() ?? [])
            // User-configured servers only: other APM packages are not "existing".
            .filter((server) => server.source !== 'apm')
            .map((server) => ({ id: server.name, source: 'config' }))
        : await existingIds(kind, options.workdir)
    const seen = new Set<string>()
    for (const item of existing) {
      const normalized = normalizeApmId(item.id)
      const apmId = apmIds.get(normalized)
      if (!apmId || seen.has(normalized)) continue
      seen.add(normalized)
      conflicts.push({
        kind,
        normalizedId: normalized,
        apmId,
        existingId: item.id,
        existingSource: item.source,
        resolution: resolutions[resolutionKey(kind, normalized)] ?? 'existing',
      })
    }
  }
  return conflicts
}

export { readApmDeployedScope }
