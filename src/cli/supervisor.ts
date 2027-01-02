/**
 * CLI supervisor: relaunch OpenFox after an abnormal exit.
 *
 * A bare `openfox` install has no systemd unit, so a crash used to be the end of
 * the process. The parent now spawns the real server as a child and relaunches
 * it (bounded backoff) when it dies abnormally — the crash guard's report in the
 * log file explains what happened.
 *
 * Signals from the human (SIGINT/SIGTERM), the update restart and exit code 0
 * end the chain: only crashes are retried.
 */

import { spawn, type ChildProcess } from 'node:child_process'
import { appendToLogFile, readLogTail } from '../server/utils/log-file.js'
import { RESTART_EXIT_CODE } from '../server/utils/self-restart.js'

export const RELAUNCH_BACKOFF_MS = [1_000, 3_000, 10_000, 30_000]
/** A child that lived this long resets the backoff (it was a real run, not a crash loop). */
export const STABLE_UPTIME_MS = 60_000
/** Give up after this many consecutive crashes: a manual relaunch is expected. */
export const MAX_CONSECUTIVE_CRASHES = 5

export interface SupervisorOptions {
  /** Child entry script (defaults to this CLI's script path). */
  script?: string
  /** Arguments for the child (defaults to the current process.argv slice). */
  args?: string[]
  /** Relaunch implementation, injectable for tests. */
  spawnChild?: (script: string, args: string[]) => ChildProcess
}

function defaultSpawn(script: string, args: string[], noBrowser = false): ChildProcess {
  return spawn(process.execPath, [...process.execArgv, script, ...args], {
    stdio: 'inherit',
    windowsHide: true,
    // The child must not build its own supervisor chain.
    env: { ...process.env, OPENFOX_SUPERVISED: '1', ...(noBrowser ? { OPENFOX_NO_BROWSER: '1' } : {}) },
  })
}

/**
 * Wrap this CLI process in a crash-restarting supervisor.
 * Returns the exit code of the final child (or 1 when it keeps crashing).
 */
export function runSupervisor(options: SupervisorOptions = {}): Promise<number> {
  const script = options.script ?? process.argv[1]
  if (!script) return Promise.resolve(1)
  const args = options.args ?? process.argv.slice(2)
  let currentArgs = [...args]
  let restartNoBrowser = false
  const spawnChild = options.spawnChild ?? ((s: string, a: string[]) => defaultSpawn(s, a, restartNoBrowser))

  return new Promise<number>((resolve) => {
    let consecutive = 0
    let stopping = false

    const stop = (signal: NodeJS.Signals) => {
      stopping = true
      const child = current
      if (child && !child.killed) child.kill(signal)
    }
    process.on('SIGINT', () => stop('SIGINT'))
    process.on('SIGTERM', () => stop('SIGTERM'))

    let current: ChildProcess | null = null

    const launch = () => {
      const startedAt = Date.now()
      current = spawnChild(script, currentArgs)

      current.on('exit', (code, signal) => {
        if (stopping) {
          resolve(code ?? (signal ? 1 : 0))
          return
        }
        const uptime = Date.now() - startedAt
        if (code === 0) {
          // Clean shutdown (human stop) — end the chain.
          resolve(0)
          return
        }
        if (code === RESTART_EXIT_CODE) {
          // The server asked for an update restart: relaunch at once, no backoff,
          // and never reopen a browser tab since the UI is already open.
          consecutive = 0
          restartNoBrowser = true
          if (!currentArgs.includes('--no-browser')) currentArgs = [...currentArgs, '--no-browser']
          appendToLogFile(`[${new Date().toISOString()}] [INFO] supervisor relaunching after update restart`)
          setTimeout(launch, 200)
          return
        }
        if (uptime >= STABLE_UPTIME_MS) consecutive = 0
        consecutive++

        const tail = readLogTail(4096, 3)
        appendToLogFile(
          `[${new Date().toISOString()}] [BACKOFF] supervisor relaunch #${consecutive} ` +
            `(exit=${code ?? 'null'}, signal=${signal ?? 'none'}, uptimeSec=${Math.round(uptime / 1000)})` +
            (tail.length > 0 ? ` lastLog=${JSON.stringify(tail)}` : ''),
        )

        if (consecutive >= MAX_CONSECUTIVE_CRASHES) {
          try {
            console.error(
              `OpenFox crashed ${consecutive} times in a row — giving up.\n` + `See the crash log for the cause.`,
            )
          } catch {
            // stderr gone: the log carries the report.
          }
          resolve(1)
          return
        }

        const delay = RELAUNCH_BACKOFF_MS[Math.min(consecutive - 1, RELAUNCH_BACKOFF_MS.length - 1)]!
        setTimeout(launch, delay)
      })
    }

    launch()
  })
}
