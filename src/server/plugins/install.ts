import { execFile } from 'node:child_process'
import { cp, mkdir, readdir, readFile, rename, rm } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { promisify } from 'node:util'
import { buildProxyEnv } from '../utils/shell.js'

const execFileP = promisify(execFile)

/**
 * npm is `npm.cmd` on Windows: Node refuses to spawn it without a shell
 * (CVE-2024-27980), so the command goes through cmd.exe there as one string.
 * Arguments containing spaces (e.g. `C:\Users\Foo Bar\...`) are double-quoted for cmd.exe.
 */
function npmExec(args: string[], options: { cwd?: string; timeout: number; env: Record<string, string | undefined> }) {
  const win = process.platform === 'win32'
  const opts = { ...options, shell: win, windowsHide: true }
  if (!win) return execFileP('npm', args, opts)
  const quoted = args.map((arg) => (/\s/.test(arg) ? `"${arg}"` : arg))
  return execFileP(['npm', ...quoted].join(' '), [], opts)
}

export function parseGithubUrl(githubUrl: string): { owner: string; repo: string; cloneUrl: string } {
  const parsed = githubUrl.match(/github\.com\/([^/]+)\/([^/?#]+)/)
  if (!parsed) throw new Error('Invalid GitHub URL')
  const owner = parsed[1]!
  const repo = parsed[2]!.replace(/\.git$/, '')
  if (!/^[a-zA-Z0-9_.-]+$/.test(repo)) throw new Error('Invalid repository name')
  return { owner, repo, cloneUrl: `https://github.com/${owner}/${repo}.git` }
}

export function sanitizePackageName(name: string): string {
  const sanitized = name.replace(/^@/, '').replace(/[/\\]/g, '__')
  if (!/^[a-zA-Z0-9_.-]+$/.test(sanitized)) throw new Error('Invalid package name')
  return sanitized
}

async function ensureGit(): Promise<void> {
  try {
    await execFileP('git', ['--version'], { timeout: 5000 })
  } catch {
    throw new Error('git is not installed or not found in PATH')
  }
}

const PRESERVED_PLUGIN_FILES = new Set(['credentials.json', 'credentials.key', 'settings.json'])
const PRESERVED_PLUGIN_DIRS = new Set(['data'])

function isPreservedPluginEntry(name: string): boolean {
  if (PRESERVED_PLUGIN_FILES.has(name) || PRESERVED_PLUGIN_DIRS.has(name)) return true
  return /\.(?:db|sqlite|sqlite3)(?:-(?:wal|shm))?$/i.test(name)
}

async function backupPluginState(targetDir: string, backupDir: string): Promise<boolean> {
  let entries: string[]
  try {
    entries = await readdir(targetDir)
  } catch {
    return false
  }
  const toSave = entries.filter(isPreservedPluginEntry)
  if (toSave.length === 0) return false
  await mkdir(backupDir, { recursive: true })
  for (const name of toSave) {
    await cp(join(targetDir, name), join(backupDir, name), { recursive: true })
  }
  return true
}

async function restorePluginState(backupDir: string, targetDir: string): Promise<void> {
  let entries: string[]
  try {
    entries = await readdir(backupDir)
  } catch {
    return
  }
  for (const name of entries) {
    await cp(join(backupDir, name), join(targetDir, name), { recursive: true, force: true })
  }
  await rm(backupDir, { recursive: true, force: true })
}

export async function installPluginFromGithub(githubUrl: string, pluginsDir: string): Promise<string> {
  const { repo, cloneUrl } = parseGithubUrl(githubUrl)
  await mkdir(pluginsDir, { recursive: true })
  await ensureGit()

  const targetDir = join(pluginsDir, repo)
  const tmpDir = join(pluginsDir, `.${repo}-tmp-${Date.now()}`)
  const backupDir = join(pluginsDir, `.${repo}-state-${Date.now()}`)
  try {
    await execFileP('git', ['clone', '--depth', '1', cloneUrl, tmpDir], {
      timeout: 60000,
      env: { ...process.env, ...(await buildProxyEnv()) },
    })
    const hasBackup = await backupPluginState(targetDir, backupDir)
    await rm(targetDir, { recursive: true, force: true })
    await rename(tmpDir, targetDir)
    if (hasBackup) await restorePluginState(backupDir, targetDir)
    await buildIfNeeded(targetDir)
    return targetDir
  } catch (error) {
    await rm(tmpDir, { recursive: true, force: true })
    await rm(backupDir, { recursive: true, force: true })
    throw error
  }
}

export async function installPluginFromNpm(packageName: string, pluginsDir: string): Promise<string> {
  await mkdir(pluginsDir, { recursive: true })
  await npmExec(['install', '--no-audit', '--no-fund', '--prefix', pluginsDir, packageName], {
    timeout: 180000,
    env: { ...process.env, ...(await buildProxyEnv()) },
  })
  await removeNpmArtifacts(pluginsDir)
  return join(pluginsDir, 'node_modules', packageName)
}

/**
 * `npm install --prefix` drops a package.json / lockfile at the prefix root as
 * install bookkeeping. The plugins directory is user-facing (it is scanned for
 * plugin packages, and users can open it from the UI), so strip those files
 * once the install is done. `node_modules/.package-lock.json` is npm-internal
 * state that would otherwise go stale after uninstalls.
 */
export async function removeNpmArtifacts(pluginsDir: string): Promise<void> {
  await rm(join(pluginsDir, 'package.json'), { force: true })
  await rm(join(pluginsDir, 'package-lock.json'), { force: true })
  await rm(join(pluginsDir, 'node_modules', '.package-lock.json'), { force: true })
}

export async function installPluginFromPath(sourcePath: string, pluginsDir: string): Promise<string> {
  await mkdir(pluginsDir, { recursive: true })
  const targetDir = join(pluginsDir, sanitizePackageName(basename(sourcePath)))
  const backupDir = join(pluginsDir, `.${sanitizePackageName(basename(sourcePath))}-state-${Date.now()}`)
  const hasBackup = await backupPluginState(targetDir, backupDir)
  await rm(targetDir, { recursive: true, force: true })
  await cp(sourcePath, targetDir, {
    recursive: true,
    filter: (source) => {
      const name = basename(source)
      return name !== 'node_modules' && name !== '.git'
    },
  })
  if (hasBackup) await restorePluginState(backupDir, targetDir)
  await buildIfNeeded(targetDir)
  return targetDir
}

export async function buildIfNeeded(directory: string): Promise<void> {
  let manifest: { scripts?: Record<string, string> } = {}
  try {
    manifest = JSON.parse(await readFile(join(directory, 'package.json'), 'utf8')) as typeof manifest
  } catch {
    return
  }
  if (!manifest.scripts?.['build']) return
  await npmExec(['install', '--no-audit', '--no-fund'], {
    cwd: directory,
    timeout: 180000,
    env: { ...process.env, ...(await buildProxyEnv()) },
  })
  await npmExec(['run', 'build'], {
    cwd: directory,
    timeout: 180000,
    env: { ...process.env, ...(await buildProxyEnv()) },
  })
}
