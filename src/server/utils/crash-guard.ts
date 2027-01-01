/**
 * Crash guard: the last line of defence.
 *
 * Installed at the very start of the CLI entry (before any plugin loads), so a
 * synchronous throw in a timer, a listener, or plugin code leaves evidence
 * instead of a silent process death.
 *
 * On a fatal error it writes the stack, the memory profile and what was running
 * to the crash log, prints a readable message with the log path, and exits with
 * a non-zero code. A periodic memory sample (60 s) lands in the same log so an
 * OOM run shows its growth curve next time.
 */

import { memoryUsage } from 'node:process'
import { appendToLogFile, getLogFilePath } from './log-file.js'

export interface CrashContextProvider {
  (): Record<string, unknown>
}

export interface CrashGuardOptions {
  /** Stop the memory sampler (tests). */
  memorySampleMs?: number
  /** Disable the periodic memory sample. */
  disableMemorySample?: boolean
  /**
   * Exit (1) after reporting an uncaught exception. On for the CLI (the
   * supervisor relaunches a fresh process), off for in-process test servers
   * where a hostile handler would kill the vitest worker.
   */
  fatalExit?: boolean
}

let contextProvider: CrashContextProvider | undefined
let installed = false
let memoryTimer: ReturnType<typeof setInterval> | undefined
const handlers: Array<(...args: never[]) => void> = []

const activeTools = new Map<string, Map<string, number>>()

/** Register what to report at crash time (sessions, background processes, …). */
export function setCrashContextProvider(provider: CrashContextProvider | undefined): void {
  contextProvider = provider
}

/** Record that a tool call started (for the crash report). */
export function noteActiveTool(sessionId: string, toolName: string): void {
  let tools = activeTools.get(sessionId)
  if (!tools) {
    tools = new Map()
    activeTools.set(sessionId, tools)
  }
  tools.set(toolName, (tools.get(toolName) ?? 0) + 1)
}

/** Clear one in-flight tool call record. */
export function clearActiveTool(sessionId: string, toolName: string): void {
  const tools = activeTools.get(sessionId)
  if (!tools) return
  const count = (tools.get(toolName) ?? 0) - 1
  if (count > 0) tools.set(toolName, count)
  else tools.delete(toolName)
  if (tools.size === 0) activeTools.delete(sessionId)
}

export function listActiveTools(): Array<{ sessionId: string; tool: string; count: number }> {
  const out: Array<{ sessionId: string; tool: string; count: number }> = []
  for (const [sessionId, tools] of activeTools) {
    for (const [tool, count] of tools) out.push({ sessionId, tool, count })
  }
  return out
}

export function resetActiveTools(): void {
  activeTools.clear()
}

export function memorySnapshot(): Record<string, number> {
  const usage = memoryUsage()
  return {
    rss: Math.round(usage.rss / 1024 / 1024),
    heapUsed: Math.round(usage.heapUsed / 1024 / 1024),
    heapTotal: Math.round(usage.heapTotal / 1024 / 1024),
    external: Math.round(usage.external / 1024 / 1024),
  }
}

function describeContext(): Record<string, unknown> {
  const context: Record<string, unknown> = {
    pid: process.pid,
    uptimeSec: Math.round(process.uptime()),
    memoryMB: memorySnapshot(),
    activeTools: listActiveTools(),
  }
  if (contextProvider) {
    try {
      const extra = contextProvider()
      Object.assign(context, extra)
    } catch (error) {
      context['contextProviderError'] = error instanceof Error ? error.message : String(error)
    }
  }
  return context
}

function logLine(level: string, message: string, context: Record<string, unknown>): string {
  let serialized: string
  try {
    serialized = JSON.stringify(context)
  } catch {
    serialized = '{}'
  }
  return `[${new Date().toISOString()}] [${level}] ${message} ${serialized}`
}

function reportFatal(kind: string, error: unknown): void {
  const message = error instanceof Error ? error.message : String(error)
  const stack = error instanceof Error ? error.stack : undefined
  const context = describeContext()
  appendToLogFile(logLine('FATAL', `${kind}: ${message}`, { ...context, stack }))

  // A human reading the terminal must know where the evidence is.
  const logPath = getLogFilePath()
  try {
    console.error(
      `OpenFox crashed (${kind}): ${message}\n` +
        (stack ? `${stack}\n` : '') +
        `Memory: ${JSON.stringify(context['memoryMB'])}\n` +
        (logPath ? `Full report: ${logPath}\n` : ''),
    )
  } catch {
    // stderr gone (closed terminal): the log file is the report.
  }
}

/**
 * Install the fatal handlers + memory sampler. Idempotent.
 *
 * The handlers are a diagnostic net, not a recovery mechanism: after an
 * uncaught exception the process state is unknown, so we exit cleanly (1) and
 * let the CLI supervisor (src/cli/index.ts) relaunch on a fresh process.
 */
export function installCrashGuard(options: CrashGuardOptions = {}): void {
  if (installed) return
  installed = true
  const fatalExit = options.fatalExit ?? true

  handlers.push(((error: Error) => {
    reportFatal('uncaughtException', error)
    if (fatalExit) process.exit(1)
  }) as NodeJS.UncaughtExceptionListener)

  handlers.push(((reason: unknown) => {
    reportFatal('unhandledRejection', reason)
    // Rejections are not fatal in Node by default: keep the process alive.
  }) as NodeJS.UnhandledRejectionListener)

  handlers.push(((warning: Error) => {
    appendToLogFile(
      logLine('WARN', `process warning: ${warning.name}: ${warning.message}`, {
        code: (warning as NodeJS.ErrnoException).code,
        memoryMB: memorySnapshot(),
      }),
    )
  }) as NodeJS.WarningListener)

  process.on('uncaughtException', handlers[0] as NodeJS.UncaughtExceptionListener)
  process.on('unhandledRejection', handlers[1] as NodeJS.UnhandledRejectionListener)
  process.on('warning', handlers[2] as NodeJS.WarningListener)

  if (!options.disableMemorySample) {
    const intervalMs = options.memorySampleMs ?? 60_000
    memoryTimer = setInterval(() => {
      try {
        appendToLogFile(logLine('INFO', 'memory sample', memorySnapshot()))
      } catch {
        // Never let the sampler take the process down.
      }
    }, intervalMs)
    memoryTimer.unref?.()
  }
}

/** Test hook: remove handlers so a test file can reinstall with new options. */
export function resetCrashGuardForTests(): void {
  if (memoryTimer) clearInterval(memoryTimer)
  memoryTimer = undefined
  for (const handler of handlers) {
    process.off('uncaughtException', handler as NodeJS.UncaughtExceptionListener)
    process.off('unhandledRejection', handler as NodeJS.UnhandledRejectionListener)
    process.off('warning', handler as NodeJS.WarningListener)
  }
  handlers.length = 0
  installed = false
  contextProvider = undefined
  activeTools.clear()
}
