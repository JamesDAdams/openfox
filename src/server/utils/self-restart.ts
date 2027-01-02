import { spawn } from 'node:child_process'

type RestartShutdown = (restart: boolean) => void

let shutdownRequest: RestartShutdown | null = null
let restarting = false

/** True when the process was started by `openfox service install` (systemd). */
export function isServiceMode(): boolean {
  return process.env['OPENFOX_SERVICE'] === 'true'
}

/** Registers the server shutdown routine (set by createServer). */
export function setRestartHandler(fn: RestartShutdown | null): void {
  shutdownRequest = fn
  restarting = false
}

/** Exit code asking the CLI supervisor to relaunch immediately (update restart). */
export const RESTART_EXIT_CODE = 75

/** True when a CLI supervisor owns this process (bare `openfox`, no systemd). */
export function isSupervised(): boolean {
  return process.env['OPENFOX_SUPERVISED'] === '1'
}

/** Detached copy of this process: same node flags and CLI args, no browser tab. */
export function respawnSelf(): void {
  const script = process.argv[1]
  if (!script) return
  // `--no-browser` doubles as the marker of a restart chain: never stack it.
  const args = process.argv.slice(2)
  if (!args.includes('--no-browser')) args.push('--no-browser')
  const env: NodeJS.ProcessEnv = { ...process.env, OPENFOX_NO_BROWSER: '1' }
  delete env['OPENFOX_SUPERVISED']
  spawn(process.execPath, [...process.execArgv, script, ...args], {
    detached: true,
    // A terminal install keeps printing there; any other parent (service,
    // IDE pipe) gets no inherited stream.
    stdio: process.stdout.isTTY ? 'inherit' : 'ignore',
    windowsHide: true,
    env,
  }).unref()
}

/**
 * Restart the running server. systemd owns service installs; every other
 * install (macOS, Windows, bare `openfox`) relaunches itself after a clean
 * shutdown, which is what makes the update modal work without systemd.
 * One restart at a time: a double click cannot shut the server down twice.
 */
export function triggerRestart(): void {
  if (isServiceMode()) {
    spawn('openfox service restart', { detached: true, stdio: 'ignore', shell: true, windowsHide: true }).unref()
    return
  }
  if (restarting) return
  const shutdown = shutdownRequest
  if (!shutdown) return
  restarting = true
  // Let the HTTP response leave before the server stops listening.
  setTimeout(() => shutdown(true), 200)
}
