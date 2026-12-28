import { readdir, readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import type { PluginContext, PluginDefinition, PluginManifest } from '../../plugin/index.js'
import { pluginManifestSchema } from '../../plugin/index.js'
import type { PluginContributionSummary, PluginCapability } from '../../shared/plugin.js'
import { EMPTY_PLUGIN_CONTRIBUTIONS } from '../../shared/plugin.js'
import type { PluginRegistry } from './registry.js'

export interface PluginDiagnostic {
  packageName: string
  version?: string
  source: string
  loaded: boolean
  apiVersion: number
  displayName: string
  description?: string
  author?: string
  icon?: string
  logo?: string
  capabilities: PluginCapability[]
  timeoutMs?: number
  enabled: boolean
  error?: string
  authAdapters: string[]
  transportAdapters: string[]
  presets: string[]
  contributions: PluginContributionSummary
}

export interface LoadPluginsOptions {
  registry: PluginRegistry
  configDirectory: string
  cwd?: string
  createContext?: (manifest: PluginManifest, source: string) => PluginContext
  onModule?: (packageName: string, module: Partial<PluginDefinition>) => void
  shouldLoad?: (packageName: string) => boolean
}

export function pluginRoots(configDirectory: string, cwd?: string): string[] {
  const pluginsDir = join(configDirectory, 'plugins')
  return [pluginsDir, join(pluginsDir, 'node_modules'), join(cwd ?? process.cwd(), 'node_modules')]
}

export function resolvePluginEntry(manifest: PluginManifest): string | undefined {
  return manifest.openfox.entry ?? manifest.openfox.plugin
}

function parseAuthorString(rawPkg: Record<string, unknown>): string | undefined {
  const author = rawPkg['author']
  if (typeof author === 'string') {
    const cleaned = author
      .replace(/<[^>]*>/g, '')
      .replace(/\([^)]*\)/g, '')
      .trim()
    if (cleaned) return cleaned
  }
  if (
    typeof author === 'object' &&
    author !== null &&
    'name' in author &&
    typeof (author as { name?: unknown }).name === 'string'
  ) {
    const name = ((author as { name: string }).name || '').trim()
    if (name) return name
  }

  const repo = rawPkg['repository']
  const repoUrl =
    typeof repo === 'string'
      ? repo
      : typeof repo === 'object' &&
          repo !== null &&
          'url' in repo &&
          typeof (repo as { url?: unknown }).url === 'string'
        ? (repo as { url: string }).url
        : undefined
  if (repoUrl) {
    const m = repoUrl.match(/github\.com[/:]([^/]+)/)
    if (m?.[1]) return m[1]
  }

  const homepage = typeof rawPkg['homepage'] === 'string' ? rawPkg['homepage'] : undefined
  if (homepage) {
    const m = homepage.match(/github\.com[/:]([^/]+)/)
    if (m?.[1]) return m[1]
  }

  return undefined
}

export async function readPluginManifest(packageDir: string): Promise<PluginManifest | undefined> {
  try {
    const raw = JSON.parse(await readFile(join(packageDir, 'package.json'), 'utf8')) as unknown
    const parsed = pluginManifestSchema.safeParse(raw)
    if (!parsed.success) return undefined
    const data = parsed.data
    const author =
      data.openfox.author ??
      (raw && typeof raw === 'object' ? parseAuthorString(raw as Record<string, unknown>) : undefined)
    return {
      name: data.name,
      version: data.version,
      ...(author ? { author } : {}),
      openfox: {
        apiVersion: data.openfox.apiVersion,
        ...(data.openfox.entry ? { entry: data.openfox.entry } : {}),
        ...(data.openfox.plugin ? { plugin: data.openfox.plugin } : {}),
        ...(data.openfox.displayName ? { displayName: data.openfox.displayName } : {}),
        ...(data.openfox.description ? { description: data.openfox.description } : {}),
        ...(author ? { author } : {}),
        ...(data.openfox.icon ? { icon: data.openfox.icon } : {}),
        ...(data.openfox.logo ? { logo: data.openfox.logo } : {}),
        ...(data.openfox.capabilities ? { capabilities: data.openfox.capabilities as PluginCapability[] } : {}),
        ...(data.openfox.timeoutMs ? { timeoutMs: data.openfox.timeoutMs } : {}),
      },
    }
  } catch {
    return undefined
  }
}

function baseDiagnostic(manifest: PluginManifest, source: string): PluginDiagnostic {
  return {
    packageName: manifest.name,
    version: manifest.version,
    source,
    loaded: false,
    apiVersion: manifest.openfox.apiVersion,
    displayName: manifest.openfox.displayName ?? manifest.name,
    ...(manifest.openfox.description ? { description: manifest.openfox.description } : {}),
    ...(manifest.author || manifest.openfox.author ? { author: manifest.author ?? manifest.openfox.author } : {}),
    ...(manifest.openfox.icon ? { icon: manifest.openfox.icon } : {}),
    ...(manifest.openfox.logo ? { logo: manifest.openfox.logo } : {}),
    capabilities: manifest.openfox.capabilities ?? [],
    ...(manifest.openfox.timeoutMs ? { timeoutMs: manifest.openfox.timeoutMs } : {}),
    enabled: true,
    authAdapters: [],
    transportAdapters: [],
    presets: [],
    contributions: { ...EMPTY_PLUGIN_CONTRIBUTIONS },
  }
}

export interface LoadPluginFromDirectoryOptions {
  registry: PluginRegistry
  packageDir: string
  manifest: PluginManifest
  createContext?: (manifest: PluginManifest, source: string) => PluginContext
  onModule?: (packageName: string, module: Partial<PluginDefinition>) => void
  cacheBust?: boolean
  /** Module already imported by a parallel preload pass (skips the dynamic import). */
  preloadedModule?: Partial<PluginDefinition>
  /** Error raised while importing the module in the preload pass. */
  preloadError?: string
}

export async function loadPluginFromDirectory(options: LoadPluginFromDirectoryOptions): Promise<PluginDiagnostic> {
  const { registry, packageDir, manifest } = options
  const diagnostic = baseDiagnostic(manifest, packageDir)

  if (manifest.openfox.apiVersion !== 1 && manifest.openfox.apiVersion !== 2) {
    diagnostic.error = `Unsupported OpenFox plugin API version: ${manifest.openfox.apiVersion}`
    return diagnostic
  }

  const entry = resolvePluginEntry(manifest)
  if (!entry) {
    diagnostic.error = 'Plugin package.json is missing openfox.entry'
    return diagnostic
  }

  if (!(await entryExists(packageDir, entry))) {
    diagnostic.error = `Plugin entry not found: ${entry}; run the plugin build or reinstall it`
    return diagnostic
  }

  if (options.preloadError !== undefined) {
    diagnostic.error = options.preloadError
    return diagnostic
  }

  const context = options.createContext?.(manifest, packageDir) ?? noopContext(manifest)
  registry.beginPlugin(manifest.name, context)
  try {
    const module =
      options.preloadedModule ??
      ((await importPluginModule(packageDir, entry, options.cacheBust)) as Partial<PluginDefinition>)
    if (typeof module.register !== 'function') throw new Error('Plugin does not export register(registry)')
    options.onModule?.(manifest.name, module)
    await module.register(registry)
    diagnostic.loaded = true
    diagnostic.contributions = registry.getContributionSummary(manifest.name)
    const conflicts = registry.getConflicts()
    if (conflicts.length > 0) {
      diagnostic.loaded = false
      diagnostic.error = conflicts.join('; ')
      registry.removePlugin(manifest.name)
      diagnostic.contributions = registry.getContributionSummary(manifest.name)
    }
    registry.clearConflicts()
    diagnostic.authAdapters = contributionIds(registry, manifest.name, 'auth')
    diagnostic.transportAdapters = contributionIds(registry, manifest.name, 'transport')
    diagnostic.presets = contributionIds(registry, manifest.name, 'preset')
  } catch (error) {
    diagnostic.error = error instanceof Error ? error.message : String(error)
    registry.removePlugin(manifest.name)
    registry.clearConflicts()
  } finally {
    registry.endPlugin()
  }

  return diagnostic
}

async function entryExists(packageDir: string, entry: string): Promise<boolean> {
  return stat(join(packageDir, entry)).then(
    () => true,
    () => false,
  )
}

/** Import a plugin's entry module. Kept separate so imports can be issued in parallel. */
export async function importPluginModule(
  packageDir: string,
  entry: string,
  cacheBust?: boolean,
): Promise<Partial<PluginDefinition>> {
  const entryUrl = pathToFileURL(join(packageDir, entry)).href
  return (await import(cacheBust ? `${entryUrl}?v=${Date.now()}` : entryUrl)) as Partial<PluginDefinition>
}

function contributionIds(registry: PluginRegistry, pluginId: string, kind: string): string[] {
  return registry
    .listContributions(pluginId)
    .filter((entry) => entry.kind === kind)
    .map((entry) => entry.id)
}

function noopContext(manifest: PluginManifest): PluginContext {
  return {
    id: manifest.name,
    version: manifest.version,
    runtime: { mode: 'production', configDirectory: '' },
    logger: { debug: () => {}, info: () => {}, warn: () => {}, error: () => {} },
    storage: { get: () => undefined, set: () => {} },
    settings: () => ({}),
    notify: () => {},
    publish: () => {},
  }
}

async function packageDirectories(root: string): Promise<string[]> {
  let entries
  try {
    entries = await readdir(root, { withFileTypes: true })
  } catch {
    return []
  }
  const directories: string[] = []
  for (const entry of entries) {
    const entryPath = join(root, entry.name)
    const isDirectory =
      entry.isDirectory() || (entry.isSymbolicLink() && (await stat(entryPath).catch(() => undefined))?.isDirectory())
    if (!isDirectory) continue
    if (entry.name.startsWith('@')) {
      const scoped = await readdir(entryPath, { withFileTypes: true }).catch(() => [])
      for (const child of scoped) {
        const childPath = join(entryPath, child.name)
        const childIsDirectory =
          child.isDirectory() ||
          (child.isSymbolicLink() && (await stat(childPath).catch(() => undefined))?.isDirectory())
        if (childIsDirectory) directories.push(childPath)
      }
    } else {
      directories.push(entryPath)
    }
  }
  return directories
}

export async function loadPlugins(options: LoadPluginsOptions): Promise<PluginDiagnostic[]> {
  const seen = new Set<string>()
  const diagnostics: PluginDiagnostic[] = []

  interface Candidate {
    packageDir: string
    manifest: PluginManifest
  }
  const candidates: Candidate[] = []

  for (const root of pluginRoots(options.configDirectory, options.cwd)) {
    for (const packageDir of await packageDirectories(root)) {
      const manifest = await readPluginManifest(packageDir)
      if (!manifest) continue
      if (seen.has(manifest.name)) continue
      seen.add(manifest.name)
      if (options.shouldLoad && !options.shouldLoad(manifest.name)) {
        diagnostics.push({ ...baseDiagnostic(manifest, packageDir), enabled: false })
        continue
      }
      candidates.push({ packageDir, manifest })
    }
  }

  // Import every entry module in parallel: module evaluation is I/O-bound
  // (each plugin pulls in its own dependency graph) and dominates startup.
  // Registry writes stay sequential below because beginPlugin/register share
  // one current-plugin slot in the registry.
  const preloads = await Promise.all(
    candidates.map(async ({ packageDir, manifest }) => {
      const entry = resolvePluginEntry(manifest)
      if (!entry) return { module: undefined, error: undefined }
      try {
        return { module: await importPluginModule(packageDir, entry), error: undefined }
      } catch (error) {
        return { module: undefined, error: error instanceof Error ? error.message : String(error) }
      }
    }),
  )

  for (const [index, { packageDir, manifest }] of candidates.entries()) {
    const preload = preloads[index]!
    diagnostics.push(
      await loadPluginFromDirectory({
        ...options,
        packageDir,
        manifest,
        ...(preload.module ? { preloadedModule: preload.module } : {}),
        ...(preload.error !== undefined ? { preloadError: preload.error } : {}),
      }),
    )
  }

  return diagnostics
}

export { loadPlugins as loadProviderPlugins }
export type { PluginDiagnostic as ProviderPluginDiagnostic }
