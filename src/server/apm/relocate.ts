import { access, cp, mkdir, readFile, rename, rm, writeFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { dirname, join } from 'node:path'
import { getApmScopePaths, parseApmLockfile } from './cli.js'

const OPENFOX_DIR = '.openfox'
const MCP_FROM = '.github/mcp.json'
const MCP_TO = `${OPENFOX_DIR}/mcp.json`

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

async function writeMcpServers(file: string, servers: Record<string, unknown>): Promise<void> {
  if (Object.keys(servers).length === 0) {
    await rm(file, { force: true })
    return
  }
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, JSON.stringify({ mcpServers: servers }, null, 2), 'utf-8')
}

async function moveMcpServers(
  workdir: string,
  names: Set<string>,
  direction: 'toOpenfox' | 'toHarness',
): Promise<void> {
  if (names.size === 0) return
  const from = join(workdir, direction === 'toOpenfox' ? MCP_FROM : MCP_TO)
  const to = join(workdir, direction === 'toOpenfox' ? MCP_TO : MCP_FROM)
  if (!(await pathExists(from))) return
  const source = await readMcpServers(from)
  const moved: Record<string, unknown> = {}
  for (const name of names) {
    if (name in source) {
      moved[name] = source[name]
      delete source[name]
    }
  }
  if (Object.keys(moved).length === 0) return
  const target = await readMcpServers(to)
  await writeMcpServers(to, { ...target, ...moved })
  await writeMcpServers(from, source)
}

async function readPlan(workdir: string): Promise<{ pairs: DeployedPair[]; mcpNames: Set<string> }> {
  const { lockfilePath } = getApmScopePaths('project', workdir)
  const lockfile = await parseApmLockfile(lockfilePath)
  return {
    pairs: skillPairs((lockfile?.dependencies ?? []).flatMap((dep) => dep.deployedFiles)),
    mcpNames: new Set<string>([...(lockfile?.mcpServers ?? []), ...Object.keys(lockfile?.mcpConfigs ?? {})]),
  }
}

/**
 * APM deploys project skills to `.agents/skills/` and MCP servers to
 * `.github/mcp.json`. OpenFox owns both under `.openfox/`, so move them there
 * after an install/update. The lockfile is left untouched: its deployed IDs
 * still tag the `.openfox/` copies as APM-provided.
 */
export async function relocateApmProjectFiles(workdir: string | undefined): Promise<void> {
  if (!workdir?.trim()) return
  const { pairs, mcpNames } = await readPlan(workdir)
  for (const pair of pairs) {
    const dest = join(workdir, pair.openfox)
    // A user-authored skill already lives there: leave APM's copy in place so
    // conflict resolution (not a silent overwrite) decides which one wins.
    if (await pathExists(dest)) continue
    await movePath(join(workdir, pair.apm), dest)
  }
  await moveMcpServers(workdir, mcpNames, 'toOpenfox')
}

/**
 * Put relocated APM files back where `apm uninstall` expects them so APM can
 * clean up its own deployments. Only lockfile-deployed paths move.
 */
export async function restoreApmProjectFiles(workdir: string | undefined): Promise<void> {
  if (!workdir?.trim()) return
  const { pairs, mcpNames } = await readPlan(workdir)
  for (const pair of pairs) {
    await movePath(join(workdir, pair.openfox), join(workdir, pair.apm))
  }
  await moveMcpServers(workdir, mcpNames, 'toHarness')
}
