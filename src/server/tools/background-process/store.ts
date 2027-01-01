import type { BackgroundProcess, LogLine } from './types.js'
import { killProcessTree } from '../../utils/process-tree.js'

const MAX_PER_SESSION = 5

/** Ring-buffer caps: a chatty background process must not grow the heap forever. */
export const MAX_LOG_LINES = 5000
export const MAX_LOG_BYTES = 1_000_000

interface LogBuffer {
  lines: LogLine[]
  bytes: number
  /** Offset of the first retained line (lines are evicted from the front). */
  baseOffset: number
  /** Offset the next appended line will get. */
  nextOffset: number
}

const processesBySession = new Map<string, Map<string, BackgroundProcess>>()
const logsByProcess = new Map<string, LogBuffer>()

export function getMaxPerSession(): number {
  return MAX_PER_SESSION
}

export function getProcess(processId: string, sessionId: string): BackgroundProcess | undefined {
  return processesBySession.get(sessionId)?.get(processId)
}

export function getSessionProcesses(sessionId: string): BackgroundProcess[] {
  const sessionProcesses = processesBySession.get(sessionId)
  if (!sessionProcesses) return []
  return Array.from(sessionProcesses.values())
}

export function getSessionProcessCount(sessionId: string): number {
  return getSessionProcesses(sessionId).filter((p) => p.status !== 'exited').length
}

export function createProcess(sessionId: string, name: string, command: string, cwd: string): BackgroundProcess | null {
  const count = getSessionProcessCount(sessionId)
  if (count >= MAX_PER_SESSION) {
    return null
  }

  const process: BackgroundProcess = {
    id: crypto.randomUUID(),
    sessionId,
    name,
    command,
    cwd,
    pid: null,
    status: 'pending',
    exitCode: null,
    createdAt: Date.now(),
    startedAt: null,
    endedAt: null,
  }

  if (!processesBySession.has(sessionId)) {
    processesBySession.set(sessionId, new Map())
  }
  processesBySession.get(sessionId)!.set(process.id, process)
  logsByProcess.set(process.id, { lines: [], bytes: 0, baseOffset: 0, nextOffset: 0 })

  return process
}

export function startProcess(processId: string, sessionId: string, pid: number): BackgroundProcess | undefined {
  const process = getProcess(processId, sessionId)
  if (!process) return undefined

  process.pid = pid
  process.status = 'running'
  process.startedAt = Date.now()
  return process
}

export function updateStatus(
  processId: string,
  sessionId: string,
  status: BackgroundProcess['status'],
  exitCode?: number | null,
): BackgroundProcess | undefined {
  const process = getProcess(processId, sessionId)
  if (!process) return undefined

  process.status = status
  if (exitCode !== undefined) {
    process.exitCode = exitCode
  }
  if (status === 'exited' || status === 'stopping') {
    process.endedAt = Date.now()
  }
  return process
}

export function removeProcess(processId: string, sessionId: string): boolean {
  const sessionProcesses = processesBySession.get(sessionId)
  if (!sessionProcesses) return false

  const deleted = sessionProcesses.delete(processId)
  logsByProcess.delete(processId)
  return deleted
}

export function appendLog(processId: string, content: string, stream: 'stdout' | 'stderr' = 'stdout'): void {
  const buffer = logsByProcess.get(processId)
  if (!buffer) return

  const line: LogLine = {
    offset: buffer.nextOffset,
    content,
    timestamp: Date.now(),
    stream,
  }
  buffer.lines.push(line)
  buffer.bytes += content.length
  buffer.nextOffset += 1

  // Evict the oldest lines past either cap. Offsets stay monotonic, so a
  // consumer paging with `since` keeps working even after eviction.
  while (buffer.lines.length > MAX_LOG_LINES || (buffer.bytes > MAX_LOG_BYTES && buffer.lines.length > 1)) {
    const removed = buffer.lines.shift()!
    buffer.bytes -= removed.content.length
    buffer.baseOffset = removed.offset + 1
  }
}

export function getLogs(processId: string, offset = 0, limit?: number): LogLine[] {
  const buffer = logsByProcess.get(processId)
  if (!buffer) return []
  const { lines } = buffer
  // `offset` is a global line offset; translate it into the retained window.
  const start = Math.max(0, offset - buffer.baseOffset)
  const startIndex = Math.min(start, lines.length)
  const end = limit !== undefined ? Math.min(startIndex + limit, lines.length) : lines.length
  return lines.slice(startIndex, end)
}

export interface PaginatedLogs {
  lines: LogLine[]
  totalLines: number
  nextOffset: number
  hasMore: boolean
}

export function getLogsPaginated(processId: string, since = 0, maxLines = 500): PaginatedLogs {
  const buffer = logsByProcess.get(processId)
  const lines = buffer?.lines ?? []
  const baseOffset = buffer?.baseOffset ?? 0
  const totalLines = buffer?.nextOffset ?? 0

  const startIndex = Math.max(0, since - baseOffset)
  const slicedLogs = lines.slice(startIndex, startIndex + maxLines)

  const lastLine = slicedLogs[slicedLogs.length - 1]
  const nextOffset = lastLine ? lastLine.offset + 1 : Math.max(since, totalLines)
  const hasMore = startIndex + slicedLogs.length < lines.length

  return {
    lines: slicedLogs,
    totalLines,
    nextOffset,
    hasMore,
  }
}

export function clearLogs(processId: string): void {
  logsByProcess.set(processId, { lines: [], bytes: 0, baseOffset: 0, nextOffset: 0 })
}

export function getProcessById(processId: string): BackgroundProcess | undefined {
  for (const sessionProcesses of processesBySession.values()) {
    const proc = sessionProcesses.get(processId)
    if (proc) return proc
  }
  return undefined
}

export function cleanupAllProcesses(): void {
  for (const sessionProcesses of processesBySession.values()) {
    for (const proc of sessionProcesses.values()) {
      if (proc.status === 'running' && proc.pid) {
        killProcessTree(proc.pid)
      }
    }
  }
  processesBySession.clear()
  logsByProcess.clear()
}
