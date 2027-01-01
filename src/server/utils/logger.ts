type LogLevel = 'debug' | 'info' | 'warn' | 'error'
type Mode = 'development' | 'production' | 'test'

import { appendToLogFile } from './log-file.js'

const LEVELS: Record<LogLevel, number> = {
  debug: 0,
  info: 1,
  warn: 2,
  error: 3,
}

let currentLevel: LogLevel = 'info'

export function setLogLevel(level?: LogLevel, mode?: Mode): void {
  // Use mode-based default if no level specified
  if (mode && !level) {
    currentLevel = mode === 'development' ? 'debug' : mode === 'test' ? 'error' : 'warn'
  } else {
    currentLevel = level ?? 'info'
  }
}

export function getDefaultLogLevel(mode: Mode): LogLevel {
  return mode === 'development' ? 'debug' : mode === 'test' ? 'error' : 'warn'
}

function shouldLog(level: LogLevel): boolean {
  return LEVELS[level] >= LEVELS[currentLevel]
}

/**
 * JSON.stringify that survives circular references and BigInt. A logger that
 * throws is worse than no logger: it turns an error report into a crash.
 */
export function safeStringify(context: Record<string, unknown>): string {
  try {
    const seen = new WeakSet<object>()
    return JSON.stringify(context, (_key, value) => {
      if (typeof value === 'bigint') return value.toString()
      if (typeof value === 'object' && value !== null) {
        if (seen.has(value)) return '[Circular]'
        seen.add(value)
      }
      return value
    })
  } catch (error) {
    try {
      return JSON.stringify({ unserializable: String(error) })
    } catch {
      return '{"unserializable":"unknown"}'
    }
  }
}

function formatMessage(level: LogLevel, message: string, context?: Record<string, unknown>): string {
  const timestamp = new Date().toISOString()
  const prefix = `[${timestamp}] [${level.toUpperCase()}]`

  if (context && Object.keys(context).length > 0) {
    return `${prefix} ${message} ${safeStringify(context)}`
  }

  return `${prefix} ${message}`
}

function write(
  level: LogLevel,
  consoleFn: (line: string) => void,
  message: string,
  context?: Record<string, unknown>,
): void {
  try {
    const line = formatMessage(level, message, context)
    // Warnings and errors also go to the crash log file, whatever the console
    // level filters: a silent terminal must not erase the evidence.
    if (level === 'warn' || level === 'error') appendToLogFile(line)
    if (shouldLog(level)) consoleFn(line)
  } catch {
    // Logging must never break the caller.
  }
}

export const logger = {
  debug(message: string, context?: Record<string, unknown>): void {
    write(
      'debug',
      (line) => {
        // eslint-disable-next-line no-console
        console.debug(line)
      },
      message,
      context,
    )
  },

  info(message: string, context?: Record<string, unknown>): void {
    write(
      'info',
      (line) => {
        // eslint-disable-next-line no-console
        console.info(line)
      },
      message,
      context,
    )
  },

  warn(message: string, context?: Record<string, unknown>): void {
    write('warn', (line) => console.warn(line), message, context)
  },

  error(message: string, context?: Record<string, unknown>): void {
    write('error', (line) => console.error(line), message, context)
  },
}

/** Test hook: write a raw line to the crash log (bypasses level filtering). */
export function writeLogFileLine(line: string): void {
  try {
    appendToLogFile(line)
  } catch {
    // Never throw.
  }
}
