/**
 * Guard against an agent killing the OpenFox process itself.
 *
 * An agent legitimately needs to kill processes on *its* ports (dev servers,
 * Vite, watchdogs…). What it must never do is take down the server that hosts
 * it — that kills every other session and the UI. Only commands aiming at the
 * port OpenFox listens on (10369 by default, resolved at runtime) or at the
 * process identity (openfox/node/pkill/killall or the server's own PID) are
 * refused; every other port stays freely killable.
 */

import { getServerBaseUrl } from '../server-info.js'

export const DEFAULT_OPENFOX_PORT = 10_369

/** Port this OpenFox instance listens on (null before it has listened). */
export function currentServerPort(): number {
  const baseUrl = getServerBaseUrl()
  if (baseUrl) {
    try {
      const port = Number(new URL(baseUrl).port)
      if (Number.isFinite(port) && port > 0) return port
    } catch {
      // Fall through to the default.
    }
  }
  const envPort = Number(process.env['OPENFOX_PORT'])
  if (Number.isFinite(envPort) && envPort > 0) return envPort
  return DEFAULT_OPENFOX_PORT
}

export interface SelfKillMatch {
  /** What in the command would take OpenFox down. */
  target: string
}

const KILL_VERB = /\b(?:kill|pkill|killall|fuser|taskkill|Stop-Process)\b/i
const LSOF_VERB = /\blsof\b/i
const PORT_HELPER = /\b(?:lsof|fuser|ss|netstat|killport|npx\s+kill-port)\b/i
const SHELL_KILL_VERB = /\b(?:pkill|killall)\b/i

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

/**
 * True when the command would terminate this OpenFox process.
 * Returns the offending fragment (for the error message) or null.
 */
export function detectSelfKillCommand(
  command: string,
  options: { port?: number; pid?: number } = {},
): SelfKillMatch | null {
  if (!command) return null
  const port = options.port ?? currentServerPort()
  const pid = options.pid ?? process.pid
  // Strip quoted content so `grep "kill 10369"` is not a hit — a match needs
  // an actual kill verb outside of plain text.
  const outsideQuotes = command.replace(/'[^']*'/g, "''").replace(/"[^"]*"/g, '""')

  if (!KILL_VERB.test(outsideQuotes) && !(LSOF_VERB.test(outsideQuotes) && PORT_HELPER.test(outsideQuotes))) {
    return null
  }

  // `kill -9 -1` / `kill 1` style broadcast kills (dangerous: hits everything).
  if (/\bkill\b[^;|&]*\s-(?:9|KILL)?\s*-1\b/i.test(outsideQuotes) || /\bkill\b\s+-1\b/i.test(outsideQuotes)) {
    return { target: 'kill -1 (all processes)' }
  }

  // Anything resolving the port this server listens on.
  const portPattern = new RegExp(
    `\\b(?:lsof|fuser|netstat|ss|killport|kill-port)\\b[^;&]*\\b(?:tcp:|udp:)?[-:T]*${escapeRegExp(String(port))}\\b`,
    'i',
  )
  if (portPattern.test(outsideQuotes)) {
    return { target: `port ${port}` }
  }
  // `lsof -ti:10369 | xargs kill` split across a pipe: the port helper check
  // above still sees the port on the same pipeline, but be explicit about a
  // bare `lsof -ti <port>` used with xargs.
  if (
    /lsof\b[^;&]*\b-t\b/.test(outsideQuotes) &&
    new RegExp(`\\b${escapeRegExp(String(port))}\\b`).test(outsideQuotes)
  ) {
    return { target: `port ${port}` }
  }

  // Process-identity kills: pkill/killall matching the server runtime.
  if (SHELL_KILL_VERB.test(outsideQuotes)) {
    if (/\bopenfox\b/i.test(outsideQuotes) || /\bnode\b/i.test(outsideQuotes)) {
      return { target: 'openfox process' }
    }
  }

  // Killing the server PID directly (numeric literal, $PPID, or $$-1).
  const numericPid = new RegExp(`\\bkill\\b[^;&|]*\\b${pid}\\b`)
  if (numericPid.test(outsideQuotes)) {
    return { target: `pid ${pid}` }
  }
  if (/\bkill\b[^;&|]*\$\{?PPID\}?/i.test(outsideQuotes)) {
    return { target: 'parent process (the OpenFox server)' }
  }

  return null
}

export const SELF_KILL_REFUSED_MESSAGE =
  'Refused: this command would kill the OpenFox process that hosts this session. ' +
  'Killing processes on other ports is fine — only the OpenFox server itself is protected.'
