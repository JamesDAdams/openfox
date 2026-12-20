import { access, cp, mkdir, readdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { createHash } from 'node:crypto'
import { dirname, join } from 'node:path'
import { getApmScopePaths, parseApmLockfile } from './cli.js'

const OPENFOX_DIR = '.openfox'
const MCP_FROM = '.github/mcp.json'
const MCP_TO = `${OPENFOX_DIR}/mcp.json`
const RELOCATED_MARKER = `${OPENFOX_DIR}/.apm-relocated.json`
const AGENTS_DIR = `${OPENFOX_DIR}/agents`
// Extra harness copies (claude/opencode/…) are parked outside `agents/` so they
// are not re-discovered as skills/agents or picked up by conflict detection.
const AGENT_DUPLICATES_DIR = `${OPENFOX_DIR}/.apm-duplicates`

async function pathExists(target: string): Promise<boolean> {
  try {
    await access(target, constants.R_OK)
    return true
  } catch {
    return false
  }
}

async function movePath(src: string, dest: string): Promise<void> {
  if (!(await pathExists(src))) return
  await mkdir(dirname(dest), { recursive: true })
  await rm(dest, { recursive: true, force: true })
  try {
    await rename(src, dest)
  } catch {
    await cp(src, dest, { recursive: true })
    await rm(src, { recursive: true, force: true })
  }
}

async function hashFile(file: string): Promise<string> {
  return createHash('sha256')
    .update(await readFile(file))
    .digest('hex')
}

/**
 * Content hash of a directory tree. Tells a relocated mirror OpenFox moved
 * and left untouched from one the user edited in between.
 */
async function hashTree(dir: string): Promise<string> {
  const hash = createHash('sha256')
  const walk = async (current: string, prefix: string): Promise<void> => {
    const entries = (await readdir(current, { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))
    for (const entry of entries) {
      const rel = prefix ? `${prefix}/${entry.name}` : entry.name
      const full = join(current, entry.name)
      if (entry.isDirectory()) {
        hash.update(`d:${rel}\n`)
        await walk(full, rel)
      } else if (entry.isFile()) {
        hash.update(`f:${rel}\n`)
        hash.update(await readFile(full))
      }
    }
  }
  await walk(dir, '')
  return hash.digest('hex')
}

interface AgentDuplicateMarker {
  /** Original deployed path, relative to the project root. */
  path: string
  /** Where the extra harness copy is parked under `.openfox/agents/.apm-duplicates/`. */
  backup: string
}

interface AgentMarker {
  /** sha256 of the mirror at `.openfox/agents/<id>.agent.md`. */
  hash: string
  /** Deployed path the mirror was moved from. */
  primary: string
  others: AgentDuplicateMarker[]
  /**
   * True when the `.openfox` mirror is APM's own copy (moved there by OpenFox).
   * False when a user-authored agent already occupied `.openfox/agents/<id>.agent.md`
   * and only the harness copies were swept aside.
   */
  owned?: boolean
}

interface McpSourceEntry {
  /** Source config file relative to the project root, e.g. `.mcp.json`. */
  file: string
  /** Server config exactly as that file held it (restored verbatim so APM receipts match). */
  config: unknown
  /** Whether the original file ended with a newline (APM hashes the exact bytes). */
  trailingNewline?: boolean
}

interface RelocatedMarkers {
  skills: Record<string, string>
  agents: Record<string, AgentMarker>
  /** Source MCP config entries each relocated server came from (`host -> per-file configs`). */
  mcpSources: Record<string, McpSourceEntry[]>
  /**
   * Empty harness folders (e.g. `.claude`, `.github`) OpenFox pruned after
   * relocating. APM auto-detects targets from those folders when it uninstalls,
   * so restore recreates them to hand every target back its files.
   */
  prunedDirs: string[]
}

function emptyMarkers(): RelocatedMarkers {
  return { skills: {}, agents: {}, mcpSources: {}, prunedDirs: [] }
}

async function readRelocatedMarkers(workdir: string): Promise<RelocatedMarkers> {
  const out = emptyMarkers()
  try {
    const parsed = JSON.parse(await readFile(join(workdir, RELOCATED_MARKER), 'utf-8')) as {
      skills?: unknown
      agents?: unknown
      mcpSources?: unknown
      prunedDirs?: unknown
    }
    if (Array.isArray(parsed.prunedDirs)) {
      out.prunedDirs = parsed.prunedDirs.filter((d): d is string => typeof d === 'string')
    }
    if (parsed.skills && typeof parsed.skills === 'object' && !Array.isArray(parsed.skills)) {
      for (const [name, hash] of Object.entries(parsed.skills as Record<string, unknown>)) {
        if (typeof hash === 'string') out.skills[name] = hash
      }
    }
    if (parsed.mcpSources && typeof parsed.mcpSources === 'object' && !Array.isArray(parsed.mcpSources)) {
      for (const [name, entries] of Object.entries(parsed.mcpSources as Record<string, unknown>)) {
        const list: McpSourceEntry[] = []
        for (const raw of Array.isArray(entries) ? entries : []) {
          const entry = raw as { file?: unknown; config?: unknown; trailingNewline?: unknown }
          if (typeof entry?.file === 'string') {
            list.push({
              file: entry.file,
              config: entry.config,
              ...(typeof entry.trailingNewline === 'boolean' ? { trailingNewline: entry.trailingNewline } : {}),
            })
          }
        }
        if (list.length > 0) out.mcpSources[name] = list
      }
    }
    if (parsed.agents && typeof parsed.agents === 'object' && !Array.isArray(parsed.agents)) {
      for (const [id, raw] of Object.entries(parsed.agents as Record<string, unknown>)) {
        if (!raw || typeof raw !== 'object' || Array.isArray(raw)) continue
        const entry = raw as { hash?: unknown; primary?: unknown; others?: unknown; owned?: unknown }
        if (typeof entry.hash !== 'string' || typeof entry.primary !== 'string') continue
        const others: AgentDuplicateMarker[] = Array.isArray(entry.others)
          ? entry.others
              .map((o) => o as { path?: unknown; backup?: unknown })
              .filter((o) => typeof o.path === 'string' && typeof o.backup === 'string')
              .map((o) => ({ path: o.path as string, backup: o.backup as string }))
          : []
        out.agents[id] = {
          hash: entry.hash,
          primary: entry.primary,
          others,
          ...(entry.owned === false ? { owned: false } : {}),
        }
      }
    }
  } catch {
    // No marker yet (first relocation) or unreadable: start fresh.
  }
  return out
}

async function writeRelocatedMarkers(workdir: string, markers: RelocatedMarkers): Promise<void> {
  const file = join(workdir, RELOCATED_MARKER)
  const skillEntries = Object.entries(markers.skills).sort(([a], [b]) => a.localeCompare(b))
  const agentEntries = Object.entries(markers.agents).sort(([a], [b]) => a.localeCompare(b))
  const mcpEntries = Object.entries(markers.mcpSources).sort(([a], [b]) => a.localeCompare(b))
  const prunedDirs = Array.from(new Set(markers.prunedDirs)).sort()
  if (skillEntries.length === 0 && agentEntries.length === 0 && mcpEntries.length === 0 && prunedDirs.length === 0) {
    await rm(file, { force: true })
    return
  }
  await mkdir(dirname(file), { recursive: true })
  const payload: {
    skills?: Record<string, string>
    agents?: Record<string, AgentMarker>
    mcpSources?: Record<string, McpSourceEntry[]>
    prunedDirs?: string[]
  } = {}
  if (skillEntries.length > 0) payload.skills = Object.fromEntries(skillEntries)
  if (agentEntries.length > 0) payload.agents = Object.fromEntries(agentEntries)
  if (mcpEntries.length > 0) payload.mcpSources = Object.fromEntries(mcpEntries)
  if (prunedDirs.length > 0) payload.prunedDirs = prunedDirs
  await writeFile(file, JSON.stringify(payload, null, 2), 'utf-8')
}

interface DeployedPair {
  /** Path as APM records it in the lockfile. */
  apm: string
  /** OpenFox-owned counterpart under `.openfox/`. */
  openfox: string
}

/**
 * APM project skills live in `.agents/skills/<name>/`; OpenFox owns them in
 * `.openfox/skills/<name>/`. Only paths the lockfile claims as deployed are
 * paired, so user-authored files are never touched.
 */
function skillPairs(deployedFiles: string[]): DeployedPair[] {
  const pairs = new Map<string, DeployedPair>()
  for (const file of deployedFiles) {
    const normalized = file.replace(/\\/g, '/').replace(/^\.\//, '')
    const match = normalized.match(/^\.agents\/(skills\/[^/]+)(?:\/.*)?$/)
    if (!match?.[1]) continue
    pairs.set(match[1], { apm: `.agents/${match[1]}`, openfox: `${OPENFOX_DIR}/${match[1]}` })
  }
  return Array.from(pairs.values())
}

function skillNameOf(pair: DeployedPair): string {
  return pair.apm.replace(/^\.agents\/skills\//, '')
}

const AGENT_DEPLOYED_PATTERN = /^\.(?:github|claude|opencode|cursor|codex|gemini)\/agents\/([^/]+?)(?:\.agent)?\.md$/

interface DeployedAgentFile {
  /** Path as APM records it in the lockfile. */
  path: string
  /** Agent id derived from the deployed filename. */
  id: string
}

interface AgentGroup {
  id: string
  /** Canonical deployed path moved into `.openfox/agents/<id>.agent.md`. */
  primary: string
  /** Other harness copies of the same agent, parked under `.apm-duplicates/`. */
  others: string[]
}

/** Agent files APM deployed to harness directories (`.github/agents`, `.claude/agents`, …). */
function deployedAgentFiles(deployedFiles: string[]): DeployedAgentFile[] {
  const files: DeployedAgentFile[] = []
  const seen = new Set<string>()
  for (const file of deployedFiles) {
    const normalized = file.replace(/\\/g, '/').replace(/^\.\//, '')
    const match = normalized.match(AGENT_DEPLOYED_PATTERN)
    const id = match?.[1]
    if (!id || seen.has(normalized)) continue
    seen.add(normalized)
    files.push({ path: normalized, id })
  }
  return files
}

/** OpenFox-native extension (`.agent.md`) makes a `.github/` copy the preferred mirror source. */
function agentGroups(files: DeployedAgentFile[]): AgentGroup[] {
  const byId = new Map<string, string[]>()
  for (const file of files) {
    const list = byId.get(file.id) ?? []
    list.push(file.path)
    byId.set(file.id, list)
  }
  const rank = (path: string): number => {
    if (path.startsWith('.github/agents/') && path.endsWith('.agent.md')) return 0
    if (path.endsWith('.agent.md')) return 1
    if (path.startsWith('.github/agents/')) return 2
    return 3
  }
  const groups: AgentGroup[] = []
  for (const [id, paths] of byId) {
    const sorted = [...paths].sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    groups.push({ id, primary: sorted[0]!, others: sorted.slice(1) })
  }
  return groups.sort((a, b) => a.id.localeCompare(b.id))
}

function agentMirrorPath(id: string): string {
  return `${AGENTS_DIR}/${id}.agent.md`
}

/** Parking path for extra harness copies, mirroring the original relative path. */
function agentBackupPath(originalPath: string): string {
  return `${AGENT_DUPLICATES_DIR}/${originalPath.replace(/\./g, '_')}`
}

async function readMcpServers(file: string): Promise<Record<string, unknown>> {
  try {
    const parsed = JSON.parse(await readFile(file, 'utf-8')) as { mcpServers?: unknown }
    return parsed.mcpServers && typeof parsed.mcpServers === 'object' && !Array.isArray(parsed.mcpServers)
      ? { ...(parsed.mcpServers as Record<string, unknown>) }
      : {}
  } catch {
    return {}
  }
}

async function writeMcpServers(file: string, servers: Record<string, unknown>, trailingNewline = false): Promise<void> {
  if (Object.keys(servers).length === 0) {
    await rm(file, { force: true })
    return
  }
  await mkdir(dirname(file), { recursive: true })
  const body = JSON.stringify({ mcpServers: servers }, null, 2)
  await writeFile(file, trailingNewline ? `${body}\n` : body, 'utf-8')
}

/** Project MCP config files APM may write to, in scan order. */
const MCP_SOURCE_FILES = ['.github/mcp.json', '.mcp.json', '.cursor/mcp.json']

/** Original file bytes' trailing-newline state, needed to reproduce APM's hash exactly. */
async function hasTrailingNewline(file: string): Promise<boolean> {
  try {
    const raw = await readFile(file, 'utf-8')
    return raw.endsWith('\n')
  } catch {
    return false
  }
}

async function moveMcpServers(
  workdir: string,
  names: Set<string>,
  direction: 'toOpenfox' | 'toHarness',
  mcpSources: Record<string, McpSourceEntry[]>,
): Promise<void> {
  if (names.size === 0) return
  if (direction === 'toOpenfox') {
    for (const rel of MCP_SOURCE_FILES) {
      const from = join(workdir, rel)
      if (!(await pathExists(from))) continue
      const source = await readMcpServers(from)
      const trailingNewline = await hasTrailingNewline(from)
      const moved: Record<string, unknown> = {}
      for (const name of names) {
        if (name in source) {
          moved[name] = source[name]
          const entries = mcpSources[name] ?? []
          if (!entries.some((e) => e.file === rel)) {
            entries.push({ file: rel, config: source[name], trailingNewline })
          }
          mcpSources[name] = entries
          delete source[name]
        }
      }
      if (Object.keys(moved).length === 0) continue
      const target = await readMcpServers(join(workdir, MCP_TO))
      await writeMcpServers(join(workdir, MCP_TO), { ...target, ...moved })
      await writeMcpServers(from, source, trailingNewline)
    }
    return
  }
  // Back to harness: restore each server's exact per-file config so APM's
  // deployed hashes match and its uninstall actually removes the entry.
  const byFile = new Map<string, Record<string, unknown>>()
  const newlineByFile = new Map<string, boolean>()
  const restored = new Set<string>()
  for (const name of names) {
    const entries = mcpSources[name]
    if (!entries) continue
    for (const entry of entries) {
      const bucket = byFile.get(entry.file) ?? {}
      bucket[name] = entry.config
      byFile.set(entry.file, bucket)
      newlineByFile.set(entry.file, entry.trailingNewline === true)
    }
    delete mcpSources[name]
    restored.add(name)
  }
  // Servers with no recorded source (older marker): fall back to .github/mcp.json.
  const openfox = await readMcpServers(join(workdir, MCP_TO))
  for (const name of names) {
    if (restored.has(name) || !(name in openfox)) continue
    const bucket = byFile.get(MCP_FROM) ?? {}
    bucket[name] = openfox[name]
    byFile.set(MCP_FROM, bucket)
    restored.add(name)
  }
  for (const [rel, servers] of byFile) {
    const target = await readMcpServers(join(workdir, rel))
    const nl = newlineByFile.get(rel) ?? (await hasTrailingNewline(join(workdir, rel)))
    await writeMcpServers(join(workdir, rel), { ...target, ...servers }, nl)
  }
  if (restored.size > 0) {
    const remaining = await readMcpServers(join(workdir, MCP_TO))
    for (const name of restored) delete remaining[name]
    await writeMcpServers(join(workdir, MCP_TO), remaining)
  }
}

async function readPlan(
  workdir: string,
): Promise<{ pairs: DeployedPair[]; agents: AgentGroup[]; mcpNames: Set<string> }> {
  const { lockfilePath } = getApmScopePaths('project', workdir)
  const lockfile = await parseApmLockfile(lockfilePath)
  const deployedFiles = (lockfile?.dependencies ?? []).flatMap((dep) => dep.deployedFiles)
  return {
    pairs: skillPairs(deployedFiles),
    agents: agentGroups(deployedAgentFiles(deployedFiles)),
    mcpNames: new Set<string>([...(lockfile?.mcpServers ?? []), ...Object.keys(lockfile?.mcpConfigs ?? {})]),
  }
}

/**
 * APM deploys project skills to `.agents/skills/`, agents to harness agent
 * folders (`.github/agents/`, `.claude/agents/`, …) and MCP servers to
 * `.github/mcp.json`. OpenFox owns all three under `.openfox/`, so move them
 * there after an install/update. The lockfile is left untouched: its deployed
 * IDs still tag the `.openfox/` copies as APM-provided.
 *
 * After an update APM re-deploys fresh copies while the `.openfox/` mirrors
 * still hold the previous bytes. When a mirror is untouched (matches the
 * recorded relocation hash) the fresh APM copy replaces it; a mirror the user
 * edited is kept so conflict resolution decides.
 */
export async function relocateApmProjectFiles(workdir: string | undefined): Promise<void> {
  if (!workdir?.trim()) return
  const { pairs, agents, mcpNames } = await readPlan(workdir)
  const markers = await readRelocatedMarkers(workdir)

  const seenSkills = new Set<string>()
  for (const pair of pairs) {
    const name = skillNameOf(pair)
    seenSkills.add(name)
    const dest = join(workdir, pair.openfox)
    const src = join(workdir, pair.apm)
    if (!(await pathExists(dest))) {
      if (!(await pathExists(src))) continue
      await movePath(src, dest)
      markers.skills[name] = await hashTree(dest)
      continue
    }
    if (!(await pathExists(src))) continue
    const markerHash = markers.skills[name]
    if (markerHash && markerHash === (await hashTree(dest))) {
      await rm(dest, { recursive: true, force: true })
      await movePath(src, dest)
      markers.skills[name] = await hashTree(dest)
    }
    // Otherwise a user-authored skill lives there: leave APM's copy in place
    // so conflict resolution (not a silent overwrite) decides which one wins.
  }
  for (const name of Object.keys(markers.skills)) {
    if (!seenSkills.has(name)) delete markers.skills[name]
  }

  const seenAgents = new Set<string>()
  for (const group of agents) {
    seenAgents.add(group.id)
    const mirror = join(workdir, agentMirrorPath(group.id))
    const marker = markers.agents[group.id]
    const harnessCopies = [group.primary, ...group.others.filter((p) => p !== group.primary)]
    const existing: string[] = []
    for (const candidate of harnessCopies) {
      if (await pathExists(join(workdir, candidate))) existing.push(candidate)
    }
    if (!(await pathExists(mirror))) {
      const primary = existing.shift()
      if (!primary) continue
      await movePath(join(workdir, primary), mirror)
      const created: AgentMarker = { hash: await hashFile(mirror), primary, others: [], owned: true }
      for (const other of existing) {
        const backup = agentBackupPath(other)
        await movePath(join(workdir, other), join(workdir, backup))
        created.others.push({ path: other, backup })
      }
      markers.agents[group.id] = created
      continue
    }
    // A mirror already lives under `.openfox/agents`. If it is untouched it is
    // refreshed from the fresh APM copy; if it may be user-authored it stays,
    // but harness copies are still swept out of `.github/agents` etc.
    const untouched = Boolean(marker) && marker!.hash === (await hashFile(mirror))
    if (!marker) {
      // Pre-existing mirror with no relocation record: it may be user-authored,
      // so only the harness copies are swept aside and the mirror stays.
      markers.agents[group.id] = {
        hash: await hashFile(mirror),
        primary: group.primary,
        others: [],
        owned: false,
      }
    }
    const active = markers.agents[group.id]!
    let refreshed = false
    for (const candidate of existing) {
      if (untouched && candidate === active.primary) {
        await rm(mirror, { force: true })
        await movePath(join(workdir, candidate), mirror)
        refreshed = true
        continue
      }
      const backup = agentBackupPath(candidate)
      await movePath(join(workdir, candidate), join(workdir, backup))
      if (!active.others.some((o) => o.path === candidate)) {
        active.others.push({ path: candidate, backup })
      }
      refreshed = true
    }
    if (refreshed && untouched) active.hash = await hashFile(mirror)
  }
  for (const id of Object.keys(markers.agents)) {
    if (!seenAgents.has(id)) delete markers.agents[id]
  }

  await moveMcpServers(workdir, mcpNames, 'toOpenfox', markers.mcpSources)
  const pruned = await pruneEmptyHarnessAgentDirs(workdir, agents)
  for (const dir of pruned) markers.prunedDirs.push(dir)
  await writeRelocatedMarkers(workdir, markers)
  await cleanupApmHarnessArtifacts(workdir, { recordPruned: true })
}

/** Remove harness agent folders APM created when they end up empty (no `.github/agents` left behind). */
async function pruneEmptyHarnessAgentDirs(workdir: string, agents: AgentGroup[]): Promise<string[]> {
  const dirs = new Set<string>()
  for (const group of agents) {
    for (const path of [group.primary, ...group.others]) {
      const idx = path.lastIndexOf('/')
      if (idx > 0) dirs.add(path.slice(0, idx))
    }
  }
  return pruneEmptyDirs(workdir, dirs)
}

const HARNESS_DIRS = [
  '.agents/skills',
  '.agents',
  '.github/agents',
  '.github',
  '.claude/agents',
  '.claude/skills',
  '.claude',
  '.opencode/agents',
  '.opencode',
  '.cursor/agents',
  '.cursor',
  '.openfox/agents',
  '.openfox/skills',
  '.openfox',
]

/** Remove listed directories when they are empty, deepest first. Returns what was removed. */
async function pruneEmptyDirs(workdir: string, relPaths: Iterable<string>): Promise<string[]> {
  const ordered = Array.from(new Set(relPaths)).sort(
    (a, b) => b.split('/').length - a.split('/').length || b.length - a.length,
  )
  const removed: string[] = []
  for (const rel of ordered) {
    const dir = join(workdir, rel)
    try {
      if ((await readdir(dir)).length === 0) {
        await rm(dir, { recursive: true, force: true })
        removed.push(rel)
      }
    } catch {
      // Missing or non-empty: nothing to prune.
    }
  }
  return removed
}

const EMPTY_MCP_FILES = ['.github/mcp.json', '.mcp.json', '.openfox/mcp.json']

/** Delete MCP config files whose `mcpServers` map is empty (left behind by APM deploy/uninstall). */
async function pruneEmptyMcpFiles(workdir: string): Promise<void> {
  for (const rel of EMPTY_MCP_FILES) {
    const file = join(workdir, rel)
    if (!(await pathExists(file))) continue
    try {
      const parsed = JSON.parse(await readFile(file, 'utf-8')) as { mcpServers?: unknown }
      const servers = parsed.mcpServers
      if (servers && typeof servers === 'object' && !Array.isArray(servers) && Object.keys(servers).length === 0) {
        await rm(file, { force: true })
      }
    } catch {
      // Not valid JSON: leave the user's file alone.
    }
  }
}

/**
 * Clean up harness folders/files APM left behind (empty `.github`, `.agents`,
 * empty `mcp.json`, …) after its files were relocated under `.openfox/` or after
 * an uninstall. Only empty directories and empty MCP config files are removed.
 */
export async function cleanupApmHarnessArtifacts(
  workdir: string | undefined,
  options: { recordPruned?: boolean } = {},
): Promise<void> {
  if (!workdir?.trim()) return
  await pruneEmptyMcpFiles(workdir)
  const markers = await readRelocatedMarkers(workdir)
  // Never prune `.openfox` itself while a relocation marker lives there.
  const removed = await pruneEmptyDirs(workdir, HARNESS_DIRS)
  if (!options.recordPruned || removed.length === 0) return
  const known = new Set(markers.prunedDirs)
  let changed = false
  for (const dir of removed) {
    if (dir === OPENFOX_DIR) continue
    if (!known.has(dir)) {
      known.add(dir)
      markers.prunedDirs.push(dir)
      changed = true
    }
  }
  if (changed) await writeRelocatedMarkers(workdir, markers)
}

/**
 * Put relocated APM files back where `apm uninstall` expects them so APM can
 * clean up its own deployments. Only lockfile-deployed paths move. A fresh APM
 * deployment already sitting at the original path is never overwritten: APM
 * would see a byte mismatch and refuse the uninstall as "user-edited".
 */
export async function restoreApmProjectFiles(workdir: string | undefined): Promise<void> {
  if (!workdir?.trim()) return
  const { pairs, mcpNames } = await readPlan(workdir)
  const markers = await readRelocatedMarkers(workdir)

  for (const pair of pairs) {
    const name = skillNameOf(pair)
    const mirror = join(workdir, pair.openfox)
    const apmPath = join(workdir, pair.apm)
    const markerHash = markers.skills[name]
    if (await pathExists(mirror)) {
      if (!(await pathExists(apmPath))) {
        await movePath(mirror, apmPath)
      } else {
        const mirrorHash = await hashTree(mirror)
        if (mirrorHash === (await hashTree(apmPath))) {
          await rm(mirror, { recursive: true, force: true })
        } else if (markerHash && markerHash === mirrorHash) {
          // Untouched stale mirror superseded by APM's fresh deployment: drop it
          // instead of overwriting the fresh bytes APM is about to verify.
          await rm(mirror, { recursive: true, force: true })
        }
      }
    }
    delete markers.skills[name]
  }

  for (const [id, marker] of Object.entries(markers.agents)) {
    const mirror = join(workdir, agentMirrorPath(id))
    const primary = join(workdir, marker.primary)
    if (marker.owned !== false && (await pathExists(mirror))) {
      if (!(await pathExists(primary))) {
        await movePath(mirror, primary)
      } else {
        const mirrorHash = await hashFile(mirror)
        if (mirrorHash === (await hashFile(primary)) || marker.hash === mirrorHash) {
          await rm(mirror, { force: true })
        }
      }
    }
    for (const other of marker.others) {
      const backup = join(workdir, other.backup)
      const original = join(workdir, other.path)
      if (!(await pathExists(backup))) continue
      if (!(await pathExists(original))) {
        await movePath(backup, original)
      } else if ((await hashFile(backup)) === (await hashFile(original))) {
        await rm(backup, { force: true })
      }
    }
    delete markers.agents[id]
  }
  await rm(join(workdir, AGENT_DUPLICATES_DIR), { recursive: true, force: true })

  // Recreate the empty harness folders OpenFox pruned: APM detects install
  // targets from them and only removes entries for targets it still detects.
  for (const rel of markers.prunedDirs) {
    await mkdir(join(workdir, rel), { recursive: true }).catch(() => undefined)
  }
  markers.prunedDirs = []

  await moveMcpServers(workdir, mcpNames, 'toHarness', markers.mcpSources)
  await writeRelocatedMarkers(workdir, markers)
}
