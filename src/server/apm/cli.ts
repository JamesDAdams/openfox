import { execFile } from 'node:child_process'
import { access, readFile } from 'node:fs/promises'
import { constants } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import matter from 'gray-matter'
import { buildProxyEnv } from '../utils/shell.js'
import {
  APM_CHECK_INTERVAL_MS,
  apmItemKey,
  type ApmDependencyItem,
  type ApmMcpSummary,
  type ApmOutdatedStatus,
  type ApmScope,
  type ApmStatus,
} from '../../shared/apm.js'
import {
  clearCachedOutdated,
  getApmAutoUpdate,
  getApmTimestamps,
  getCachedOutdated,
  listApmDisabled,
  setApmLastCheckedAt,
  setApmLastUpdatedAt,
  setCachedOutdated,
  type ApmOutdatedCache,
  type CachedOutdatedEntry,
} from './state.js'
import { detectGitLabHosts, extractRepoHost } from './hosts.js'
import { resolveSelfHostedRepoRef } from './repo-ref.js'
import { detectApmConflicts } from './conflicts.js'

const execFileP = promisify(execFile)

export interface ApmBinaryInfo {
  available: boolean
  path?: string | undefined
  version?: string | undefined
}

export interface ApmExecResult {
  stdout: string
  stderr: string
  exitCode: number
}

export type ApmExecFn = (
  binPath: string,
  args: string[],
  options: { cwd: string; timeoutMs: number; env: Record<string, string> },
) => Promise<ApmExecResult>

let execOverride: ApmExecFn | null = null
let binaryOverride: ApmBinaryInfo | null = null

export function setApmRunnerForTests(
  overrides: { exec?: ApmExecFn | null; binary?: ApmBinaryInfo | null } | null,
): void {
  execOverride = overrides?.exec ?? null
  binaryOverride = overrides?.binary ?? null
}

async function pathReadable(targetPath: string): Promise<boolean> {
  try {
    await access(targetPath, constants.R_OK)
    return true
  } catch {
    return false
  }
}

export function getApmHome(): string {
  const configured = process.env['APM_HOME']?.trim()
  return configured || join(homedir(), '.apm')
}

export function getApmScopePaths(
  scope: ApmScope,
  workdir?: string,
): {
  baseDir: string
  execCwd: string
  manifestPath: string
  lockfilePath: string
} {
  if (scope === 'global') {
    const baseDir = getApmHome()
    return {
      baseDir,
      execCwd: homedir(),
      manifestPath: join(baseDir, 'apm.yml'),
      lockfilePath: join(baseDir, 'apm.lock.yaml'),
    }
  }
  if (!workdir || !workdir.trim()) {
    throw new Error('workdir is required for project APM scope')
  }
  const cleanWorkdir = workdir.trim()
  return {
    baseDir: cleanWorkdir,
    execCwd: cleanWorkdir,
    manifestPath: join(cleanWorkdir, 'apm.yml'),
    lockfilePath: join(cleanWorkdir, 'apm.lock.yaml'),
  }
}

function parseVersionText(stdout: string): string | undefined {
  const match = stdout.match(/\b(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)\b/)
  return match?.[1]
}

async function buildApmEnv(
  extraGitLabHosts: string[] = [],
  extraEnv: Record<string, string> = {},
): Promise<Record<string, string>> {
  const proxyEnv = await buildProxyEnv()
  const env: Record<string, string> = {}
  for (const [k, v] of Object.entries(process.env)) {
    if (v !== undefined) env[k] = v
  }
  Object.assign(env, proxyEnv)
  // Ensure APM never drops into CI frozen mode when OpenFox runs under CI=true.
  delete env['CI']
  env['APM_NON_INTERACTIVE'] = '1'
  // Rich tables fold/crop to the terminal width; APM's "Package" cell gets
  // truncated to `owner/repo…`, which breaks matching against the manifest.
  env['COLUMNS'] = '1000'
  Object.assign(env, extraEnv)

  // Self-hosted GitLab hosts: APM needs them to resolve nested namespaces and
  // to use GitLab token auth instead of treating the whole path as one repo.
  const hosts = new Set<string>()
  for (const entry of `${env['APM_GITLAB_HOSTS'] ?? ''},${env['GITLAB_HOST'] ?? ''}`.split(',')) {
    const trimmed = entry.trim().toLowerCase()
    if (trimmed) hosts.add(trimmed)
  }
  for (const entry of extraGitLabHosts) {
    const trimmed = entry.trim().toLowerCase()
    if (trimmed) hosts.add(trimmed)
  }
  if (hosts.size > 0) env['APM_GITLAB_HOSTS'] = Array.from(hosts).join(',')

  const extraBins = ['/opt/homebrew/bin', '/usr/local/bin', join(homedir(), '.local', 'bin')]
  const currentPath = env['PATH'] ?? ''
  const parts = currentPath.split(':').filter(Boolean)
  for (const dir of extraBins) {
    if (!parts.includes(dir)) parts.push(dir)
  }
  env['PATH'] = parts.join(':')
  return env
}

const defaultExec: ApmExecFn = async (binPath, args, options) => {
  try {
    const { stdout, stderr } = await execFileP(binPath, args, {
      cwd: options.cwd,
      timeout: options.timeoutMs,
      env: options.env,
      maxBuffer: 4 * 1024 * 1024,
    })
    return { stdout: stdout ?? '', stderr: stderr ?? '', exitCode: 0 }
  } catch (err) {
    const error = err as NodeJS.ErrnoException & { stdout?: string; stderr?: string; code?: number | string }
    if (typeof error.code === 'number') {
      return {
        stdout: error.stdout ?? '',
        stderr: error.stderr ?? error.message,
        exitCode: error.code,
      }
    }
    throw err
  }
}

async function runApmCommand(
  binPath: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  extraGitLabHosts: string[] = [],
  extraEnv: Record<string, string> = {},
): Promise<ApmExecResult> {
  const env = await buildApmEnv(extraGitLabHosts, extraEnv)
  const fn = execOverride ?? defaultExec
  return fn(binPath, args, { cwd, timeoutMs, env })
}

export async function findApmBinary(): Promise<ApmBinaryInfo> {
  if (binaryOverride) return binaryOverride

  const candidates = [
    'apm',
    '/opt/homebrew/bin/apm',
    '/usr/local/bin/apm',
    join(homedir(), '.local', 'bin', 'apm'),
    join(homedir(), '.cargo', 'bin', 'apm'),
  ]

  for (const candidate of candidates) {
    try {
      const res = await runApmCommand(candidate, ['--version'], homedir(), 5000)
      if (res.exitCode === 0) {
        return {
          available: true,
          path: candidate,
          version: parseVersionText(res.stdout || res.stderr),
        }
      }
    } catch {
      // try next candidate
    }
  }

  return { available: false }
}

export function validateApmPackageRef(rawRef: string): string {
  const trimmed = rawRef.trim()
  if (!trimmed) {
    throw new Error('APM repository reference cannot be empty')
  }
  if (/[\s\0\r\n]/.test(trimmed)) {
    throw new Error('APM repository reference must not contain whitespace or control characters')
  }
  if (trimmed.startsWith('-')) {
    throw new Error('Invalid APM repository reference')
  }
  return trimmed
}

interface RawManifestDepObject {
  git?: unknown
  path?: unknown
  ref?: unknown
  alias?: unknown
  name?: unknown
  marketplace?: unknown
  id?: unknown
  registry?: unknown
  version?: unknown
}

export interface ParsedApmManifest {
  name?: string | undefined
  version?: string | undefined
  targets?: string[] | undefined
  target?: string | string[] | undefined
  dependencies: {
    raw: string
    repoKey: string
    uninstallKey?: string | undefined
    ref?: string | undefined
  }[]
}

interface RawLockDep {
  host?: unknown
  repo_url?: unknown
  materialization_repo_url?: unknown
  resolved_ref?: unknown
  resolved_commit?: unknown
  name?: unknown
  version?: unknown
  virtual_path?: unknown
  package_type?: unknown
  deployed_files?: unknown
  deployed_file_hashes?: unknown
  local_path?: unknown
  source?: unknown
  marketplace_plugin_name?: unknown
  discovered_via?: unknown
}

export interface ParsedApmLockfile {
  dependencies: {
    repoUrl: string
    name?: string | undefined
    version?: string | undefined
    resolvedRef?: string | undefined
    resolvedCommit?: string | undefined
    packageType?: string | undefined
    host?: string | undefined
    deployedFiles: string[]
    /** sha256 (`sha256:…`) APM recorded per deployed file, when the lockfile has them. */
    deployedFileHashes: Record<string, string>
    localPath?: string | undefined
    marketplaceRef?: string | undefined
  }[]
  mcpServers: string[]
  mcpConfigs: Record<string, Record<string, unknown>>
  mcpConfigProvenance: Record<string, string>
}

function parseYamlSafe(raw: string): Record<string, unknown> | null {
  try {
    const engine = (matter as unknown as { engines?: { yaml?: { parse?: (s: string) => unknown } } }).engines?.yaml
    if (engine?.parse) {
      const parsed = engine.parse(raw)
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>
      }
      return null
    }
    const parsed = matter(`---\n${raw}\n---`).data
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null
  } catch {
    return null
  }
}

export function normalizeApmRepoKey(input: string): string {
  let clean = input.trim()
  const hashIdx = clean.indexOf('#')
  if (hashIdx > 0) clean = clean.slice(0, hashIdx)
  clean = clean.replace(/^https?:\/\/github\.com\//i, '')
  clean = clean.replace(/^ssh:\/\/git@github\.com\//i, '')
  clean = clean.replace(/^git@github\.com:/i, '')
  clean = clean.replace(/^https?:\/\//i, '')
  clean = clean.replace(/^ssh:\/\/git@/i, '')
  clean = clean.replace(/^git@([^:]+):/i, '$1/')
  clean = clean.replace(/\.git\//i, '/')
  clean = clean.replace(/\.git$/i, '')
  return clean.replace(/\/+$/, '')
}

function parseManifestDepEntry(entry: unknown): { raw: string; repoKey: string; ref?: string | undefined } | null {
  if (typeof entry === 'string') {
    const trimmed = entry.trim()
    if (!trimmed) return null
    const hashIdx = trimmed.indexOf('#')
    const ref = hashIdx > 0 ? trimmed.slice(hashIdx + 1) : undefined
    return {
      raw: trimmed,
      repoKey: normalizeApmRepoKey(trimmed),
      ...(ref ? { ref } : {}),
    }
  }
  if (entry && typeof entry === 'object' && !Array.isArray(entry)) {
    const obj = entry as RawManifestDepObject
    if (typeof obj.name === 'string' && typeof obj.marketplace === 'string') {
      const raw = `${obj.name}@${obj.marketplace}`
      return {
        raw,
        repoKey: raw,
        ...(typeof obj.version === 'string' ? { ref: obj.version } : {}),
      }
    }
    if (typeof obj.id === 'string') {
      return {
        raw: obj.id,
        repoKey: normalizeApmRepoKey(obj.id),
        ...(typeof obj.version === 'string' ? { ref: obj.version } : {}),
      }
    }
    if (typeof obj.git === 'string') {
      const base = normalizeApmRepoKey(obj.git)
      const sub = typeof obj.path === 'string' && obj.path ? `/${obj.path.replace(/^\/+/, '')}` : ''
      const ref = typeof obj.ref === 'string' ? obj.ref : undefined
      // APM selects a git dependency by `host/owner/repo[/subpath]` when the host
      // is explicit (self-hosted GitLab); `owner/repo/sub` is ambiguous there.
      // `base` already carries the host for non-GitHub hosts.
      const host = extractRepoHost(obj.git)?.host
      const hasHost = host && base.toLowerCase().startsWith(`${host.toLowerCase()}/`)
      const uninstallKey = hasHost ? `${base}${sub}` : undefined
      return {
        raw: `${obj.git}${sub}${ref ? `#${ref}` : ''}`,
        repoKey: `${base}${sub}`,
        ...(uninstallKey ? { uninstallKey } : {}),
        ...(ref ? { ref } : {}),
      }
    }
    if (typeof obj.path === 'string') {
      return { raw: obj.path, repoKey: obj.path }
    }
  }
  return null
}

export async function parseApmManifest(manifestPath: string): Promise<ParsedApmManifest | null> {
  let raw: string
  try {
    raw = await readFile(manifestPath, 'utf-8')
  } catch {
    return null
  }
  const doc = parseYamlSafe(raw)
  if (!doc) return null

  const depsObj =
    doc['dependencies'] && typeof doc['dependencies'] === 'object' && !Array.isArray(doc['dependencies'])
      ? (doc['dependencies'] as Record<string, unknown>)
      : {}
  const apmList = Array.isArray(depsObj['apm']) ? depsObj['apm'] : []
  const dependencies = apmList.map(parseManifestDepEntry).filter((x): x is NonNullable<typeof x> => x !== null)

  const targets = Array.isArray(doc['targets']) ? doc['targets'].map(String) : undefined
  const rawTarget = doc['target']
  const target =
    typeof rawTarget === 'string' ? rawTarget : Array.isArray(rawTarget) ? rawTarget.map(String) : undefined

  return {
    ...(typeof doc['name'] === 'string' ? { name: doc['name'] } : {}),
    ...(typeof doc['version'] === 'string' ? { version: doc['version'] } : {}),
    ...(targets ? { targets } : {}),
    ...(target !== undefined ? { target } : {}),
    dependencies,
  }
}

export async function parseApmLockfile(lockfilePath: string): Promise<ParsedApmLockfile | null> {
  let raw: string
  try {
    raw = await readFile(lockfilePath, 'utf-8')
  } catch {
    return null
  }
  const doc = parseYamlSafe(raw)
  if (!doc) return null

  const rawDeps = Array.isArray(doc['dependencies']) ? (doc['dependencies'] as RawLockDep[]) : []
  const dependencies = rawDeps
    .filter((d) => d && typeof d === 'object')
    .map((d) => {
      const baseRepo =
        typeof d.repo_url === 'string' ? d.repo_url : typeof d.local_path === 'string' ? d.local_path : ''
      const virtualPath =
        typeof d.virtual_path === 'string' && d.virtual_path ? `/${d.virtual_path.replace(/^\/+/, '')}` : ''
      const repoUrl = virtualPath && !baseRepo.endsWith(virtualPath) ? `${baseRepo}${virtualPath}` : baseRepo
      const marketplaceRef =
        typeof d.marketplace_plugin_name === 'string' && typeof d.discovered_via === 'string'
          ? `${d.marketplace_plugin_name}@${d.discovered_via}`
          : undefined
      return {
        repoUrl,
        ...(typeof d.name === 'string' ? { name: d.name } : {}),
        ...(typeof d.version === 'string' ? { version: d.version } : {}),
        ...(typeof d.resolved_ref === 'string' ? { resolvedRef: d.resolved_ref } : {}),
        ...(typeof d.resolved_commit === 'string' ? { resolvedCommit: d.resolved_commit } : {}),
        ...(typeof d.host === 'string' ? { host: d.host } : {}),
        ...(typeof d.package_type === 'string' ? { packageType: d.package_type } : {}),
        deployedFiles: Array.isArray(d.deployed_files) ? d.deployed_files.map(String) : [],
        deployedFileHashes:
          d.deployed_file_hashes && typeof d.deployed_file_hashes === 'object' && !Array.isArray(d.deployed_file_hashes)
            ? Object.fromEntries(
                Object.entries(d.deployed_file_hashes as Record<string, unknown>).filter(
                  (entry): entry is [string, string] => typeof entry[1] === 'string',
                ),
              )
            : {},
        ...(typeof d.local_path === 'string' ? { localPath: d.local_path } : {}),
        ...(marketplaceRef ? { marketplaceRef } : {}),
      }
    })

  const mcpServers = Array.isArray(doc['mcp_servers']) ? doc['mcp_servers'].map(String) : []
  const rawConfigs =
    doc['mcp_configs'] && typeof doc['mcp_configs'] === 'object' && !Array.isArray(doc['mcp_configs'])
      ? (doc['mcp_configs'] as Record<string, unknown>)
      : {}
  const mcpConfigs: Record<string, Record<string, unknown>> = {}
  for (const [k, v] of Object.entries(rawConfigs)) {
    if (v && typeof v === 'object' && !Array.isArray(v)) {
      mcpConfigs[k] = v as Record<string, unknown>
    }
  }

  const rawProv =
    doc['mcp_config_provenance'] &&
    typeof doc['mcp_config_provenance'] === 'object' &&
    !Array.isArray(doc['mcp_config_provenance'])
      ? (doc['mcp_config_provenance'] as Record<string, unknown>)
      : {}
  const mcpConfigProvenance: Record<string, string> = {}
  for (const [k, v] of Object.entries(rawProv)) {
    if (typeof v === 'string') mcpConfigProvenance[k] = v
  }

  return {
    dependencies,
    mcpServers,
    mcpConfigs,
    mcpConfigProvenance,
  }
}

export interface ClassifiedDeployedFiles {
  skills: string[]
  agents: string[]
  workflows: string[]
  commands: string[]
  scripts: string[]
}

export function classifyDeployedFiles(files: string[]): ClassifiedDeployedFiles {
  const skills = new Set<string>()
  const agents = new Set<string>()
  const workflows = new Set<string>()
  const commands = new Set<string>()
  const scripts = new Set<string>()
  for (const filePath of files) {
    const normalized = filePath.replace(/\\/g, '/')
    const skillMatch = normalized.match(/(?:^|\/)skills\/([^/]+)\/SKILL\.md$/)
    if (skillMatch?.[1]) {
      skills.add(skillMatch[1])
      continue
    }
    const workflowMatch = normalized.match(/(?:^|\/)workflows?\/([^/]+?)(?:\.workflow)?\.(?:json|md)$/)
    if (workflowMatch?.[1]) {
      workflows.add(workflowMatch[1])
      continue
    }
    const commandMatch = normalized.match(/(?:^|\/)(?:commands?|prompts?)\/([^/]+?)(?:\.(?:command|prompt))?\.md$/)
    if (commandMatch?.[1]) {
      commands.add(commandMatch[1])
      continue
    }
    const scriptMatch = normalized.match(/(?:^|\/)scripts?\/([^/]+?)(?:\.script)?\.md$/)
    if (scriptMatch?.[1]) {
      scripts.add(scriptMatch[1])
      continue
    }
    const agentMatch = normalized.match(/(?:^|\/)agents\/([^/]+?)(?:\.agent)?\.md$/)
    if (agentMatch?.[1]) {
      agents.add(agentMatch[1])
    }
  }
  return {
    skills: Array.from(skills).sort(),
    agents: Array.from(agents).sort(),
    workflows: Array.from(workflows).sort(),
    commands: Array.from(commands).sort(),
    scripts: Array.from(scripts).sort(),
  }
}

async function hasHarnessSignals(dir: string): Promise<boolean> {
  const signals = [
    '.github/copilot-instructions.md',
    '.github/mcp.json',
    '.github/agents',
    '.github/instructions',
    '.github/prompts',
    '.github/hooks',
    '.claude',
    'CLAUDE.md',
    '.cursor',
    '.cursorrules',
    '.opencode',
    '.codex',
    '.gemini',
    'GEMINI.md',
    '.windsurf',
    '.kiro',
    '.pi',
    '.grok',
  ]
  for (const rel of signals) {
    if (await pathReadable(join(dir, rel))) return true
  }
  return false
}

async function needsDefaultTarget(execCwd: string, manifest: ParsedApmManifest | null): Promise<boolean> {
  if (manifest?.targets && manifest.targets.length > 0) return false
  if (manifest?.target !== undefined) return false
  return !(await hasHarnessSignals(execCwd))
}

async function runCliAndFinalize(
  binPath: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  label: string,
  onSuccess?: () => void | Promise<void>,
  extraGitLabHosts: string[] = [],
): Promise<{ ok: boolean; output: string; error?: string }> {
  const res = await runApmCommand(binPath, args, cwd, timeoutMs, extraGitLabHosts)
  const output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim()
  if (res.exitCode !== 0) {
    return { ok: false, output, error: output || `apm ${label} exited with code ${res.exitCode}` }
  }
  await onSuccess?.()
  return { ok: true, output }
}

/** Move project APM deployments (skills, MCP) under `.openfox/`. */
async function relocateProjectDeployments(scope: ApmScope, workdir?: string): Promise<void> {
  if (scope !== 'project') return
  const { relocateApmProjectFiles } = await import('./relocate.js')
  await relocateApmProjectFiles(workdir)
}

export async function installApmPackage(
  scope: ApmScope,
  rawRepoRef: string,
  workdir?: string,
): Promise<{ ok: boolean; output: string; error?: string }> {
  const repoRef = validateApmPackageRef(rawRepoRef)
  const binary = await findApmBinary()
  if (!binary.available || !binary.path) {
    return {
      ok: false,
      output: '',
      error: 'APM CLI ("apm") not found. Install it from https://github.com/microsoft/apm (e.g. brew install apm).',
    }
  }

  const { execCwd, manifestPath } = getApmScopePaths(scope, workdir)
  const manifest = await parseApmManifest(manifestPath)
  const addDefaultTarget = await needsDefaultTarget(execCwd, manifest)
  const gitlabHosts = await detectGitLabHosts([repoRef])
  const resolved = await resolveSelfHostedRepoRef(repoRef)

  // Self-hosted GitLab: install through ssh + object form (`path:` for a
  // subdirectory) so APM resolves nested namespaces and uses the local git
  // credentials (SSH keys / credential helper) — no PAT field needed.
  if (resolved) {
    const dep = {
      git: resolved.git,
      ...(resolved.path ? { path: resolved.path } : {}),
      ...(resolved.ref ? { ref: resolved.ref } : {}),
    }
    const added = await addDependencyToManifest(manifestPath, dep)
    if (!added) {
      return { ok: true, output: 'Already in apm.yml' }
    }
    const hosts = [...gitlabHosts, ...(resolved.host ? [resolved.host] : [])]
    const args = ['install']
    if (scope === 'global') args.push('-g')
    if (addDefaultTarget) args.push('--target', 'copilot')
    return runCliAndFinalize(
      binary.path,
      args,
      execCwd,
      120_000,
      'install',
      async () => {
        clearCachedOutdated(scope, workdir)
        await relocateProjectDeployments(scope, workdir)
      },
      hosts,
    )
  }

  const args = ['install']
  if (scope === 'global') args.push('-g')
  args.push(repoRef)
  if (addDefaultTarget) args.push('--target', 'copilot')
  if (repoRef.startsWith('http://')) args.push('--allow-insecure')

  return runCliAndFinalize(
    binary.path,
    args,
    execCwd,
    120_000,
    'install',
    async () => {
      clearCachedOutdated(scope, workdir)
      await relocateProjectDeployments(scope, workdir)
    },
    gitlabHosts,
  )
}

interface SelfHostedDep {
  git: string
  path?: string | undefined
  ref?: string | undefined
}

/** Append an object-form dependency to apm.yml, creating the manifest if needed. */
export async function addDependencyToManifest(manifestPath: string, dep: SelfHostedDep): Promise<boolean> {
  const { mkdir, writeFile } = await import('node:fs/promises')
  const yaml = (
    matter as unknown as { engines: { yaml: { parse: (s: string) => unknown; stringify: (v: unknown) => string } } }
  ).engines.yaml
  const randId = Math.random().toString(36).slice(2, 8)
  const readResult = await readFile(manifestPath, 'utf-8').then(
    (raw) => raw,
    () => null,
  )
  let doc: Record<string, unknown>
  let name: string
  if (readResult) {
    const parsed = yaml.parse(readResult)
    doc = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {}
    name = typeof doc['name'] === 'string' && doc['name'] ? doc['name'] : `project-${randId}`
  } else {
    name = `project-${randId}`
    doc = { name, version: '1.0.0' }
  }
  doc['name'] = doc['name'] ?? name
  doc['version'] = doc['version'] ?? '1.0.0'
  const deps =
    doc['dependencies'] && typeof doc['dependencies'] === 'object' && !Array.isArray(doc['dependencies'])
      ? ({ ...(doc['dependencies'] as Record<string, unknown>) } as Record<string, unknown>)
      : {}
  const list = Array.isArray(deps['apm']) ? [...(deps['apm'] as unknown[])] : []
  // Same repository + subdirectory = same package: replace the declaration
  // (and drop duplicates) so a reinstall with another ref never leaves two
  // entries APM then refuses to uninstall as "ambiguous".
  const isSamePackage = (entry: unknown): entry is { git?: unknown; path?: unknown; ref?: unknown } =>
    Boolean(entry) &&
    typeof entry === 'object' &&
    !Array.isArray(entry) &&
    (entry as { git?: unknown }).git === dep.git &&
    ((entry as { path?: unknown }).path ?? '') === (dep.path ?? '')
  const samePackage = list.filter(isSamePackage)
  const exact = samePackage.some((entry) => (entry.ref ?? '') === (dep.ref ?? ''))
  if (exact && samePackage.length === 1) return false
  if (samePackage.length > 0) {
    const kept = list.filter((entry) => !isSamePackage(entry))
    kept.push({ ...dep })
    deps['apm'] = kept
    doc['dependencies'] = deps
    await writeFile(manifestPath, yaml.stringify(doc), 'utf-8')
    return true
  }
  list.push({ ...dep })
  deps['apm'] = list
  doc['dependencies'] = deps
  await mkdir(join(manifestPath, '..'), { recursive: true })
  await writeFile(manifestPath, yaml.stringify(doc), 'utf-8')
  return true
}

/** Merge manifest entries that point at the same git repo + subdirectory. */
async function collapseDuplicateDependencies(manifestPath: string): Promise<void> {
  let raw: string
  try {
    raw = await readFile(manifestPath, 'utf-8')
  } catch {
    return
  }
  const yaml = (
    matter as unknown as { engines: { yaml: { parse: (s: string) => unknown; stringify: (v: unknown) => string } } }
  ).engines.yaml
  let parsed: unknown
  try {
    parsed = yaml.parse(raw)
  } catch {
    return
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return
  const doc = parsed as Record<string, unknown>
  const deps = doc['dependencies']
  if (!deps || typeof deps !== 'object' || Array.isArray(deps)) return
  const depsObj = deps as Record<string, unknown>
  if (!Array.isArray(depsObj['apm'])) return
  const list = depsObj['apm'] as unknown[]
  const keyOf = (entry: unknown): string | null => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return null
    const obj = entry as { git?: unknown; path?: unknown }
    if (typeof obj.git !== 'string') return null
    return `${obj.git}\n${typeof obj.path === 'string' ? obj.path : ''}`
  }
  const seen = new Map<string, number>()
  const kept: unknown[] = []
  let changed = false
  for (const entry of list) {
    const key = keyOf(entry)
    if (key === null) {
      kept.push(entry)
      continue
    }
    const existingIdx = seen.get(key)
    if (existingIdx === undefined) {
      seen.set(key, kept.length)
      kept.push(entry)
      continue
    }
    changed = true
    const existing = kept[existingIdx] as { ref?: unknown }
    const candidate = entry as { ref?: unknown }
    // Prefer the declaration that carries a ref (pinned over unpinned).
    if (!existing.ref && candidate.ref) {
      kept[existingIdx] = entry
    }
  }
  if (!changed) return
  const { writeFile } = await import('node:fs/promises')
  depsObj['apm'] = kept
  doc['dependencies'] = depsObj
  await writeFile(manifestPath, yaml.stringify(doc), 'utf-8')
}

export async function uninstallApmPackage(
  scope: ApmScope,
  rawPkgRef: string,
  workdir?: string,
): Promise<{ ok: boolean; output: string; error?: string }> {
  const pkgRef = validateApmPackageRef(rawPkgRef)
  const binary = await findApmBinary()
  if (!binary.available || !binary.path) {
    return {
      ok: false,
      output: '',
      error: 'APM CLI ("apm") not found.',
    }
  }

  const { execCwd, manifestPath } = getApmScopePaths(scope, workdir)
  // Duplicate declarations of one package (same repository + subdir, e.g.
  // added by re-installs with a different ref) make APM refuse the uninstall
  // as ambiguous: collapse them to a single declaration first.
  await collapseDuplicateDependencies(manifestPath)
  const manifest = await parseApmManifest(manifestPath)
  const normalizedTarget = normalizeApmRepoKey(pkgRef)
  const matched = manifest?.dependencies.find((d) => d.raw === pkgRef || d.repoKey === normalizedTarget)
  // Prefer the identity APM expects (`host/path/subpath` for self-hosted hosts),
  // which is what `apm deps list` prints, else the declared ref.
  const uninstallTarget = matched?.uninstallKey ?? matched?.raw ?? pkgRef

  if (scope === 'project') {
    const { restoreApmProjectFiles } = await import('./relocate.js')
    await restoreApmProjectFiles(workdir)
  }
  const args = ['uninstall']
  if (scope === 'global') args.push('-g')
  args.push(uninstallTarget)
  const gitlabHosts = await detectGitLabHosts([uninstallTarget, ...(manifest?.dependencies ?? []).map((d) => d.raw)])

  const res = await runApmCommand(binary.path, args, execCwd, 60_000, gitlabHosts)
  let exitCode = res.exitCode
  let output = [res.stdout, res.stderr].filter(Boolean).join('\n').trim()
  if (exitCode !== 0 && scope === 'project' && needsReinstallBeforeRetry(output)) {
    // A previous attempt (or a stale relocated copy) can leave APM without
    // `apm_modules/` or with target files that no longer match its hashes.
    // Re-deploy from the preserved manifest, put the files back where APM
    // expects them, then retry once.
    const reinstall = await runApmCommand(binary.path, ['install'], execCwd, 120_000, gitlabHosts)
    if (reinstall.exitCode === 0) {
      const { restoreApmProjectFiles } = await import('./relocate.js')
      await restoreApmProjectFiles(workdir)
      const retry = await runApmCommand(binary.path, args, execCwd, 60_000, gitlabHosts)
      exitCode = retry.exitCode
      output = [retry.stdout, retry.stderr].filter(Boolean).join('\n').trim()
    }
  }
  if (exitCode !== 0) {
    return {
      ok: false,
      output,
      error: output || `apm uninstall exited with code ${exitCode}`,
    }
  }
  if (scope === 'project') {
    const { cleanupApmHarnessArtifacts } = await import('./relocate.js')
    await cleanupApmHarnessArtifacts(workdir).catch(() => undefined)
  }
  clearCachedOutdated(scope, workdir)
  return { ok: true, output }
}

/** APM's uninstall can refuse on stale target files or a missing package copy; reinstalling fixes both. */
function needsReinstallBeforeRetry(output: string): boolean {
  return (
    output.includes('not found in apm_modules') ||
    output.includes('Retained user-edited file') ||
    output.includes('could not remove tracked target files')
  )
}

export function parseOutdatedOutput(stdout: string): CachedOutdatedEntry[] {
  const trimmed = stdout.trim()
  if (!trimmed) return []

  if (trimmed.startsWith('{')) {
    try {
      const parsed = JSON.parse(trimmed) as {
        ok?: boolean
        data?: {
          packages?: Array<{
            package?: string
            lock_key?: string
            status?: string
            current?: string | null
            latest?: string | null
          }>
        }
      }
      if (parsed.ok && Array.isArray(parsed.data?.packages)) {
        return parsed.data.packages.map((p) => {
          const status: ApmOutdatedStatus =
            p.status === 'outdated' || p.status === 'up-to-date' || p.status === 'skipped' ? p.status : 'unknown'
          return {
            packageKey: p.lock_key || p.package || '',
            status,
            ...(p.current ? { current: p.current } : {}),
            ...(p.latest ? { latest: p.latest } : {}),
          }
        })
      }
    } catch {
      // fall through to text parsing
    }
  }

  const entries: CachedOutdatedEntry[] = []
  const lines = trimmed.split(/\r?\n/)
  for (const rawLine of lines) {
    // Rich tables (APM's default renderer) wrap rows in box drawing chars.
    const line = rawLine
      .replace(/[│┃]/g, '|')
      .replace(/[┏┓┗┛┡┩└┘┌┐├┤─━═┳┻╇┿]/g, ' ')
      .trim()
    if (!line) continue
    // Log lines (`[!] 1 outdated dependency found`, `[i] ...`) are not rows.
    if (/^\[[!ix*]\]/.test(line)) continue
    if (line.startsWith('Package ') || line.startsWith('---') || line.startsWith('===')) continue
    const cols = line
      .split(/\s{2,}|\t|\|/)
      .map((c) => c.trim())
      .filter(Boolean)
    if (cols[0] === 'Package') continue
    if (cols.length >= 2) {
      const statusToken = cols.find((c) => c === 'outdated' || c === 'up-to-date' || c === 'unknown' || c === 'skipped')
      if (statusToken) {
        const packageKey = cols[0]!
        const current = cols[1] && cols[1] !== '-' && cols[1] !== statusToken ? cols[1] : undefined
        const statusIdx = cols.indexOf(statusToken)
        const latestCandidate = statusIdx >= 2 ? cols[statusIdx - 1] : undefined
        const latest =
          latestCandidate && latestCandidate !== '-' && latestCandidate !== current ? latestCandidate : undefined
        entries.push({
          packageKey,
          status: statusToken as ApmOutdatedStatus,
          ...(current ? { current } : {}),
          ...(latest ? { latest } : {}),
        })
        continue
      }
    }
    const inlineMatch = line.match(/^(\S+)\s+.*\b(outdated|up-to-date)\b/i)
    if (inlineMatch?.[1] && inlineMatch[2]) {
      entries.push({
        packageKey: inlineMatch[1],
        status: inlineMatch[2].toLowerCase() as ApmOutdatedStatus,
      })
    }
  }

  return entries
}

/** Map a manifest entry to the token `apm update <pkg>` accepts (its canonical key). */
function resolveUpdateTarget(pkgRef: string, manifest: ParsedApmManifest | null): string {
  const normalized = normalizeApmRepoKey(pkgRef)
  const declared = manifest?.dependencies.find((d) => d.raw === pkgRef || d.repoKey === normalized)
  return declared?.repoKey ?? pkgRef
}

export async function checkApmOutdated(scope: ApmScope, workdir?: string): Promise<ApmOutdatedCache> {
  const checkedAt = new Date().toISOString()
  const { execCwd, lockfilePath } = getApmScopePaths(scope, workdir)

  if (!(await pathReadable(lockfilePath))) {
    const empty: ApmOutdatedCache = { checkedAt, packages: [], outdatedCount: 0 }
    setApmLastCheckedAt(scope, checkedAt, workdir)
    setCachedOutdated(scope, empty, workdir)
    return empty
  }

  const binary = await findApmBinary()
  if (!binary.available || !binary.path) {
    const errCache: ApmOutdatedCache = {
      checkedAt,
      packages: [],
      outdatedCount: 0,
      error: 'APM CLI ("apm") not found.',
    }
    setCachedOutdated(scope, errCache, workdir)
    return errCache
  }

  const args = ['outdated']
  if (scope === 'global') args.push('-g')
  const manifest = await parseApmManifest(getApmScopePaths(scope, workdir).manifestPath)
  const declared = manifest?.dependencies ?? []
  const gitlabHosts = await detectGitLabHosts(declared.map((d) => d.raw))

  const res = await runApmCommand(binary.path, args, execCwd, 60_000, gitlabHosts)
  setApmLastCheckedAt(scope, checkedAt, workdir)

  if (res.exitCode !== 0) {
    const message = [res.stderr, res.stdout].filter(Boolean).join('\n').trim() || `apm outdated exited ${res.exitCode}`
    const errCache: ApmOutdatedCache = { checkedAt, packages: [], outdatedCount: 0, error: message }
    setCachedOutdated(scope, errCache, workdir)
    return errCache
  }

  let packages = parseOutdatedOutput(res.stdout)

  // APM's lockfile does not record the transport, so `apm outdated` checks
  // ssh:// deps over HTTPS and reports them as `unknown` when the host only
  // allows SSH. Retry once forcing SSH and take that pass when it resolved
  // every dependency (an empty list means "all up to date").
  const declaresSsh = declared.some((d) => /^ssh:\/\//i.test(d.raw))
  if (declaresSsh && packages.some((p) => p.status === 'unknown')) {
    const retry = await runApmCommand(binary.path, args, execCwd, 60_000, gitlabHosts, {
      APM_GIT_PROTOCOL: 'ssh',
    })
    if (retry.exitCode === 0) {
      const retryPackages = parseOutdatedOutput(retry.stdout)
      if (!retryPackages.some((p) => p.status === 'unknown')) packages = retryPackages
    }
  }

  const outdatedCount = packages.filter((p) => p.status === 'outdated').length
  const cache: ApmOutdatedCache = { checkedAt, packages, outdatedCount }
  setCachedOutdated(scope, cache, workdir)
  return cache
}

export async function updateApmPackages(
  scope: ApmScope,
  pkgRef?: string,
  workdir?: string,
): Promise<{ ok: boolean; output: string; error?: string }> {
  const binary = await findApmBinary()
  if (!binary.available || !binary.path) {
    return {
      ok: false,
      output: '',
      error: 'APM CLI ("apm") not found.',
    }
  }

  const { execCwd, manifestPath } = getApmScopePaths(scope, workdir)
  if (!(await pathReadable(manifestPath))) {
    return { ok: true, output: 'No apm.yml manifest in this scope.' }
  }

  const args = ['update', '--yes']
  if (scope === 'global') args.push('-g')
  const manifest = await parseApmManifest(manifestPath)
  const updateTarget = pkgRef ? resolveUpdateTarget(pkgRef, manifest) : undefined
  if (updateTarget) args.push(validateApmPackageRef(updateTarget))
  const gitlabHosts = await detectGitLabHosts([
    ...(pkgRef ? [pkgRef] : []),
    ...(manifest?.dependencies ?? []).map((d) => d.raw),
  ])

  return runCliAndFinalize(
    binary.path,
    args,
    execCwd,
    120_000,
    'update',
    async () => {
      const now = new Date().toISOString()
      setApmLastUpdatedAt(scope, now, workdir)
      setApmLastCheckedAt(scope, now, workdir)
      clearCachedOutdated(scope, workdir)
      await relocateProjectDeployments(scope, workdir)
    },
    gitlabHosts,
  )
}

function depDisabled(
  disabledKeys: Set<string>,
  classified: ClassifiedDeployedFiles,
  mcpServers: string[],
): { disabled?: string[] } {
  const keys: string[] = []
  const add = (kind: 'skill' | 'agent' | 'workflow' | 'command' | 'script' | 'mcp', ids: string[]) => {
    for (const id of ids) {
      const key = apmItemKey(kind, id)
      if (disabledKeys.has(key)) keys.push(key)
    }
  }
  add('skill', classified.skills)
  add('agent', classified.agents)
  add('workflow', classified.workflows)
  add('command', classified.commands)
  add('script', classified.scripts)
  add('mcp', mcpServers)
  return keys.length > 0 ? { disabled: keys } : {}
}

function buildMcpSummaries(lockfile: ParsedApmLockfile | null): ApmMcpSummary[] {
  if (!lockfile) return []
  const summaries: ApmMcpSummary[] = []
  const names = new Set([...lockfile.mcpServers, ...Object.keys(lockfile.mcpConfigs)])
  for (const name of Array.from(names).sort()) {
    const cfg = lockfile.mcpConfigs[name]
    const rawTransport =
      typeof cfg?.['transport'] === 'string'
        ? cfg['transport']
        : typeof cfg?.['type'] === 'string'
          ? cfg['type']
          : 'stdio'
    const transport = rawTransport === 'streamable-http' ? 'http' : rawTransport
    const command = typeof cfg?.['command'] === 'string' ? cfg['command'] : undefined
    const url = typeof cfg?.['url'] === 'string' ? cfg['url'] : undefined
    const provenance = lockfile.mcpConfigProvenance[name]
    summaries.push({
      name,
      transport,
      ...(command ? { command } : {}),
      ...(url ? { url } : {}),
      ...(provenance ? { provenance } : {}),
    })
  }
  return summaries
}

export async function getApmStatus(scope: ApmScope, workdir?: string): Promise<ApmStatus> {
  const binary = await findApmBinary()
  const { manifestPath, lockfilePath } = getApmScopePaths(scope, workdir)
  const [manifest, lockfile] = await Promise.all([parseApmManifest(manifestPath), parseApmLockfile(lockfilePath)])
  const cached = getCachedOutdated(scope, workdir)
  const timestamps = getApmTimestamps(scope, workdir)

  const outdatedByKey = new Map<string, CachedOutdatedEntry>()
  for (const entry of cached?.packages ?? []) {
    outdatedByKey.set(entry.packageKey, entry)
    outdatedByKey.set(normalizeApmRepoKey(entry.packageKey), entry)
  }

  const lockedByRepo = new Map<string, ParsedApmLockfile['dependencies'][number]>()
  for (const dep of lockfile?.dependencies ?? []) {
    lockedByRepo.set(normalizeApmRepoKey(dep.repoUrl), dep)
    if (dep.host) lockedByRepo.set(normalizeApmRepoKey(`${dep.host}/${dep.repoUrl}`), dep)
    if (dep.marketplaceRef) lockedByRepo.set(dep.marketplaceRef, dep)
    if (dep.localPath) lockedByRepo.set(dep.localPath, dep)
    if (dep.name) lockedByRepo.set(dep.name, dep)
  }

  const disabledKeys = new Set(listApmDisabled(scope, workdir))
  const seenKeys = new Set<string>()
  const dependencies: ApmDependencyItem[] = []
  const allSkills = new Set<string>()
  const allAgents = new Set<string>()
  const allWorkflows = new Set<string>()
  const allCommands = new Set<string>()
  const allScripts = new Set<string>()

  for (const declared of manifest?.dependencies ?? []) {
    const locked = lockedByRepo.get(declared.repoKey) ?? lockedByRepo.get(declared.raw)
    const repoUrl = locked?.repoUrl ?? declared.repoKey
    seenKeys.add(normalizeApmRepoKey(repoUrl))
    if (declared.raw) seenKeys.add(declared.raw)

    const deployedFiles = locked?.deployedFiles ?? []
    const classified = classifyDeployedFiles(deployedFiles)
    for (const s of classified.skills) allSkills.add(s)
    for (const a of classified.agents) allAgents.add(a)
    for (const w of classified.workflows) allWorkflows.add(w)
    for (const c of classified.commands) allCommands.add(c)
    for (const s of classified.scripts) allScripts.add(s)

    const depMcpServers = Object.entries(lockfile?.mcpConfigProvenance ?? {})
      .filter(([, prov]) => {
        const cleanProv = prov.replace(/^package:/, '')
        return (
          cleanProv === locked?.name ||
          cleanProv === locked?.repoUrl ||
          normalizeApmRepoKey(cleanProv) === declared.repoKey
        )
      })
      .map(([serverName]) => serverName)
      .sort()

    const outdated =
      outdatedByKey.get(declared.repoKey) ??
      outdatedByKey.get(repoUrl) ??
      (locked?.marketplaceRef ? outdatedByKey.get(locked.marketplaceRef) : undefined)
    // A successful check that listed nothing for this dep means it is current.
    const status = outdated ?? (cached && !cached.error ? { status: 'up-to-date' as const } : undefined)

    dependencies.push({
      ref: declared.raw,
      repoUrl,
      ...(locked?.name ? { name: locked.name } : {}),
      ...(locked?.version ? { version: locked.version } : {}),
      ...(locked?.resolvedRef || declared.ref ? { resolvedRef: locked?.resolvedRef ?? declared.ref } : {}),
      ...(locked?.resolvedCommit ? { resolvedCommit: locked.resolvedCommit } : {}),
      ...(locked?.packageType ? { packageType: locked.packageType } : {}),
      skills: classified.skills,
      agents: classified.agents,
      workflows: classified.workflows,
      commands: classified.commands,
      scripts: classified.scripts,
      mcpServers: depMcpServers,
      deployedFiles,
      ...(status ? { status: status.status, updateAvailable: status.status === 'outdated' } : {}),
      ...(outdated?.latest ? { latestRef: outdated.latest } : {}),
      ...depDisabled(disabledKeys, classified, depMcpServers),
    })
  }

  // Also surface transitive or lockfile-only dependencies if not already listed
  for (const locked of lockfile?.dependencies ?? []) {
    const key = normalizeApmRepoKey(locked.repoUrl)
    if (seenKeys.has(key) || (locked.marketplaceRef && seenKeys.has(locked.marketplaceRef))) continue
    const classified = classifyDeployedFiles(locked.deployedFiles)
    for (const s of classified.skills) allSkills.add(s)
    for (const a of classified.agents) allAgents.add(a)
    for (const w of classified.workflows) allWorkflows.add(w)
    for (const c of classified.commands) allCommands.add(c)
    for (const s of classified.scripts) allScripts.add(s)
    const outdated = outdatedByKey.get(key) ?? outdatedByKey.get(locked.repoUrl)
    dependencies.push({
      ref: locked.marketplaceRef ?? locked.repoUrl,
      repoUrl: locked.repoUrl,
      ...(locked.name ? { name: locked.name } : {}),
      ...(locked.version ? { version: locked.version } : {}),
      ...(locked.resolvedRef ? { resolvedRef: locked.resolvedRef } : {}),
      ...(locked.resolvedCommit ? { resolvedCommit: locked.resolvedCommit } : {}),
      ...(locked.packageType ? { packageType: locked.packageType } : {}),
      skills: classified.skills,
      agents: classified.agents,
      workflows: classified.workflows,
      commands: classified.commands,
      scripts: classified.scripts,
      mcpServers: [],
      deployedFiles: locked.deployedFiles,
      ...(outdated ? { status: outdated.status, updateAvailable: outdated.status === 'outdated' } : {}),
      ...(outdated?.latest ? { latestRef: outdated.latest } : {}),
      ...depDisabled(disabledKeys, classified, []),
    })
  }

  const mcpServers = buildMcpSummaries(lockfile)
  const outdatedCount = cached?.outdatedCount ?? dependencies.filter((d) => d.updateAvailable).length

  for (const dep of dependencies) {
    try {
      dep.conflicts = await detectApmConflicts({
        skills: dep.skills,
        agents: dep.agents,
        workflows: dep.workflows,
        commands: dep.commands,
        scripts: dep.scripts,
        mcpServers: dep.mcpServers,
        workdir,
      })
    } catch {
      // Conflict detection is best-effort: a failure must not hide the status.
    }
  }

  return {
    available: binary.available,
    ...(binary.version ? { cliVersion: binary.version } : {}),
    ...(binary.path ? { cliPath: binary.path } : {}),
    scope,
    ...(workdir ? { workdir } : {}),
    manifestPath,
    lockfilePath,
    autoUpdate: getApmAutoUpdate(scope, workdir),
    ...(timestamps.lastCheckedAt || cached?.checkedAt
      ? { lastCheckedAt: timestamps.lastCheckedAt ?? cached?.checkedAt }
      : {}),
    ...(timestamps.lastUpdatedAt ? { lastUpdatedAt: timestamps.lastUpdatedAt } : {}),
    checkIntervalMs: APM_CHECK_INTERVAL_MS,
    dependencies,
    skills: Array.from(allSkills).sort(),
    agents: Array.from(allAgents).sort(),
    workflows: Array.from(allWorkflows).sort(),
    commands: Array.from(allCommands).sort(),
    scripts: Array.from(allScripts).sort(),
    mcpServers,
    outdatedCount,
    ...(cached?.error ? { error: cached.error } : {}),
  }
}
