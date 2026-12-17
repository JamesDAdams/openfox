import { spawn, type ChildProcess, type StdioOptions } from 'node:child_process'
import { getPlatformShell } from './platform.js'
import { resolveProxyEnv } from './proxy-env.js'

export function checkAborted(signal: AbortSignal | undefined): boolean {
  return !!signal?.aborted
}

export interface SpawnShellOptions {
  cwd: string
  detached?: boolean
  stdio?: StdioOptions
  /** Extra environment variables merged after `process.env` and the proxy vars. */
  env?: Record<string, string>
}

/**
 * HTTP(S)_PROXY env vars derived from the configured network proxy
 * (`network.proxyUrl`), for child processes that talk to the network (npm,
 * git, shell commands). Empty when no proxy is configured, or when
 * `network.proxyAutoDetect` is on and the proxy is not listening.
 */
export { resolveProxyEnv as buildProxyEnv } from './proxy-env.js'

export async function spawnShell(command: string, options: SpawnShellOptions): Promise<ChildProcess> {
  const shell = getPlatformShell()
  // cmd.exe: Node's default arg quoting escapes inner double quotes with
  // backslashes, which cmd does not understand — commands like
  // node -e "..." silently break. Mimic what Node itself does for
  // { shell: true }: /d /s /c + the whole command wrapped in quotes,
  // passed verbatim.
  const isCmd = shell.command === 'cmd.exe'
  const args = isCmd ? ['/d', '/s', '/c', `"${command}"`] : [...shell.args, command]
  const proxyEnv = await resolveProxyEnv()

  return spawn(shell.command, args, {
    ...(isCmd ? { windowsVerbatimArguments: true } : {}),
    cwd: options.cwd,
    env: { ...process.env, ...proxyEnv, ...options.env },
    stdio: options.stdio ?? ['ignore', 'pipe', 'pipe'],
    windowsHide: true,
    // detached is only useful for Unix process-group semantics; on win32 it
    // spawns a visible console window and makes MSYS binaries (tail, sleep)
    // hang on pipes. Tree-kill uses taskkill on win32, so detached is unneeded.
    ...(options.detached && process.platform !== 'win32' ? { detached: true } : {}),
  })
}

export async function spawnShellProcess(
  command: string,
  cwd: string,
  _signal?: AbortSignal,
  detached = false,
  env?: Record<string, string>,
): Promise<ChildProcess> {
  return spawnShell(command, { cwd, detached, ...(env ? { env } : {}) })
}
