import { platform, homedir } from 'node:os'
import { access, mkdir } from 'node:fs/promises'
import { constants } from 'node:fs'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { join } from 'node:path'
import { which } from './which.js'
import { serverT } from '../i18n.js'
import { OPEN_TARGET_IDS, type OpenTarget, type OpenTargetId } from '../../shared/open-targets.js'

const execFileP = promisify(execFile)

interface LaunchCommand {
  command: string
  args: string[]
  cwd?: string
}

/** Brand names — identical in every locale. */
const TARGET_LABELS: Record<Exclude<OpenTargetId, 'folder'>, string> = {
  vscode: 'VS Code',
  xcode: 'Xcode',
  'android-studio': 'Android Studio',
  intellij: 'IntelliJ IDEA',
  terminal: 'Terminal',
}

/** CLI binaries that open a directory for editor targets. */
const EDITOR_CLI: Partial<Record<OpenTargetId, string>> = {
  vscode: 'code',
  'android-studio': 'studio',
  intellij: 'idea',
}

/** macOS application bundle names, checked in /Applications then ~/Applications. */
const MAC_APP_NAMES: Partial<Record<OpenTargetId, string[]>> = {
  vscode: ['Visual Studio Code'],
  xcode: ['Xcode'],
  'android-studio': ['Android Studio'],
  intellij: ['IntelliJ IDEA', 'IntelliJ IDEA Ultimate', 'IntelliJ IDEA CE', 'IntelliJ IDEA Community Edition'],
}

const LINUX_TERMINALS = [
  'x-terminal-emulator',
  'gnome-terminal',
  'konsole',
  'xfce4-terminal',
  'kitty',
  'alacritty',
  'xterm',
]

async function findMacApp(target: OpenTargetId): Promise<string | null> {
  const names = MAC_APP_NAMES[target]
  if (!names) return null
  const roots = ['/Applications', join(homedir(), 'Applications')]
  for (const name of names) {
    for (const root of roots) {
      try {
        await access(join(root, `${name}.app`), constants.F_OK)
        return name
      } catch {
        continue
      }
    }
  }
  return null
}

async function resolveLaunch(dir: string, target: OpenTargetId, os: NodeJS.Platform): Promise<LaunchCommand | null> {
  if (target === 'folder') {
    if (os === 'darwin') return { command: 'open', args: [dir] }
    if (os === 'win32') return { command: 'explorer', args: [dir] }
    return { command: 'xdg-open', args: [dir] }
  }

  if (target === 'terminal') {
    if (os === 'darwin') return { command: 'open', args: ['-a', 'Terminal', dir] }
    if (os === 'win32') {
      if (await which('wt')) return { command: 'wt.exe', args: ['-d', dir] }
      return { command: 'cmd.exe', args: ['/c', 'start', 'cmd.exe'], cwd: dir }
    }
    for (const emulator of LINUX_TERMINALS) {
      if (await which(emulator)) return { command: emulator, args: [], cwd: dir }
    }
    return null
  }

  const cli = EDITOR_CLI[target]
  const cliPath = cli ? await which(cli) : null
  if (cliPath) return { command: cliPath, args: [dir] }

  if (os === 'darwin') {
    const app = await findMacApp(target)
    if (app) return { command: 'open', args: ['-a', app, dir] }
  }
  return null
}

function labelFor(id: OpenTargetId, os: NodeJS.Platform): string {
  if (id === 'folder') {
    if (os === 'darwin') return serverT({ en: 'Finder', fr: 'Finder' })
    if (os === 'win32') return serverT({ en: 'Explorer', fr: 'Explorateur' })
    return serverT({ en: 'Files', fr: 'Fichiers' })
  }
  return TARGET_LABELS[id]
}

/** List the applications that can open a project, in display order. */
export async function listOpenTargets(): Promise<OpenTarget[]> {
  const os = platform()
  const targets: OpenTarget[] = []
  for (const id of OPEN_TARGET_IDS) {
    const launch = await resolveLaunch('.', id, os)
    targets.push({ id, label: labelFor(id, os), available: launch !== null })
  }
  return targets
}

/** Open `dir` in the given target application (creating the directory if needed). */
export async function openInTarget(dir: string, target: OpenTargetId): Promise<void> {
  await mkdir(dir, { recursive: true })
  const os = platform()
  const launch = await resolveLaunch(dir, target, os)
  if (!launch) {
    throw new Error(
      serverT({
        en: 'No application found to open this target',
        fr: 'Aucune application trouvée pour ouvrir cette cible',
      }),
    )
  }
  try {
    await execFileP(launch.command, launch.args, {
      timeout: 5000,
      ...(launch.cwd ? { cwd: launch.cwd } : {}),
    })
  } catch (err) {
    // explorer.exe exits with code 1 even when the folder opens successfully
    if (os !== 'win32' || (err as { code?: number | string }).code !== 1) {
      throw err
    }
  }
}
