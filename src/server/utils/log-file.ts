/**
 * Persistent crash log.
 *
 * The logger normally only writes to the console: when OpenFox dies while a
 * terminal is closed (or its pipe is gone) there is no evidence left of why.
 * Everything warn/error plus the crash guards goes to
 * `<dataDir>/logs/openfox.log` (rotated 5 MB × 3).
 *
 * Writing must NEVER throw — a failing log sink would turn a recoverable
 * situation into the very crash we are trying to diagnose.
 */

import { appendFileSync, existsSync, mkdirSync, readFileSync, renameSync, rmSync, statSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { getGlobalDataDir } from '../../cli/paths.js'
import type { Mode } from '../../cli/main.js'

export const MAX_LOG_BYTES = 5 * 1024 * 1024
/** Live file + two archives: openfox.log, openfox.log.1, openfox.log.2. */
export const MAX_LOG_FILES = 3

let logFilePath: string | undefined
let maxBytes = MAX_LOG_BYTES
let currentBytes = 0
let rotating = false

/** Records are written once they cross the cap, so a single line can exceed it. */
function recordBytes(line: string): number {
  return Buffer.byteLength(line) + 1
}

export interface LogFileOptions {
  maxBytes?: number
}

/** Point the log sink at `<dataDir>/logs/openfox.log` for the given mode. */
export function configureLogFile(mode: Mode): string | undefined {
  const dir = join(getGlobalDataDir(mode), 'logs')
  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    // Directory may already exist or be unreadable: setLogFile degrades safely.
  }
  const path = join(dir, 'openfox.log')
  setLogFile(path)
  return logFilePath
}

/** Choose the log file explicitly (tests, supervisor). */
export function setLogFile(path: string | undefined, options?: LogFileOptions): void {
  logFilePath = path
  maxBytes = options?.maxBytes ?? MAX_LOG_BYTES
  currentBytes = 0
  if (!path) return
  try {
    mkdirSync(dirname(path), { recursive: true })
    currentBytes = statSync(path).size
  } catch {
    // Missing file: pretend empty.
  }
}

export function getLogFilePath(): string | undefined {
  return logFilePath
}

/** Append one line (newline added if absent). Never throws. */
export function appendToLogFile(line: string): void {
  const path = logFilePath
  if (!path) return
  try {
    const text = line.endsWith('\n') ? line : `${line}\n`
    const bytes = recordBytes(text)
    // Rotate before the write so the cap is a bound on the file, not a warning
    // about it — but never rotate away a single oversized record.
    if (currentBytes > 0 && currentBytes + bytes > maxBytes) rotateLogFile()
    appendFileSync(path, text)
    currentBytes += bytes
  } catch {
    // Logging must never break the caller.
  }
}

function rotateLogFile(): void {
  const path = logFilePath
  if (!path || rotating) return
  rotating = true
  try {
    rmSync(`${path}.${MAX_LOG_FILES - 1}`, { force: true })
    for (let i = MAX_LOG_FILES - 2; i >= 1; i--) {
      const archive = `${path}.${i}`
      if (!existsSync(archive)) continue
      renameSync(archive, `${path}.${i + 1}`)
    }
    renameSync(path, `${path}.1`)
    currentBytes = 0
  } catch {
    // Rotation is best-effort; keep appending to the live file.
    currentBytes = 0
  } finally {
    rotating = false
  }
}

/** Last non-empty lines of the log file, for the supervisor's crash report. */
export function readLogTail(maxBytesToRead = 4096, maxLines = 3): string[] {
  const path = logFilePath
  if (!path) return []
  try {
    const size = statSync(path).size
    const start = Math.max(0, size - maxBytesToRead)
    const content = readFileSync(path).subarray(start).toString('utf8')
    return content
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.length > 0)
      .slice(-maxLines)
  } catch {
    return []
  }
}
