import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setLogFile } from './log-file.js'
import {
  clearActiveTool,
  installCrashGuard,
  listActiveTools,
  memorySnapshot,
  noteActiveTool,
  resetCrashGuardForTests,
  setCrashContextProvider,
} from './crash-guard.js'

describe('crash-guard', () => {
  let dir: string
  let logPath: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'openfox-crash-guard-'))
    logPath = join(dir, 'openfox.log')
    setLogFile(logPath)
    resetCrashGuardForTests()
  })

  afterEach(async () => {
    resetCrashGuardForTests()
    setLogFile(undefined)
    await rm(dir, { recursive: true, force: true })
  })

  it('memorySnapshot reports MB values', () => {
    const snapshot = memorySnapshot()
    for (const key of ['rss', 'heapUsed', 'heapTotal', 'external']) {
      expect(typeof snapshot[key]).toBe('number')
      expect(snapshot[key]).toBeGreaterThanOrEqual(0)
    }
  })

  it('tracks and clears active tools per session', () => {
    noteActiveTool('s1', 'run_command')
    noteActiveTool('s1', 'run_command')
    noteActiveTool('s2', 'read_file')

    expect(listActiveTools()).toEqual(
      expect.arrayContaining([
        { sessionId: 's1', tool: 'run_command', count: 2 },
        { sessionId: 's2', tool: 'read_file', count: 1 },
      ]),
    )

    clearActiveTool('s1', 'run_command')
    expect(listActiveTools().find((t) => t.sessionId === 's1')?.count).toBe(1)

    clearActiveTool('s1', 'run_command')
    expect(listActiveTools().some((t) => t.sessionId === 's1')).toBe(false)
  })

  it('reports an uncaught exception into the log file with the crash context', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    installCrashGuard({ disableMemorySample: true })
    setCrashContextProvider(() => ({ activeTurns: ['session-1'] }))
    noteActiveTool('session-1', 'run_command')

    const error = new Error('boom from a timer')
    process.emit('uncaughtException', error)
    await new Promise((resolve) => setTimeout(resolve, 20))

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('FATAL')
    expect(content).toContain('uncaughtException: boom from a timer')
    expect(content).toContain('boom from a timer')
    expect(content).toContain('session-1')
    expect(content).toContain('run_command')
    expect(content).toContain('memoryMB')
    expect(content).toContain('stack')
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('OpenFox crashed'))
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining(logPath))
    expect(exitSpy).toHaveBeenCalledWith(1)

    errorSpy.mockRestore()
    exitSpy.mockRestore()
  })

  it('does not exit on uncaught exception when fatalExit is false', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    installCrashGuard({ disableMemorySample: true, fatalExit: false })

    process.emit('uncaughtException', new Error('non fatal host'))
    await new Promise((resolve) => setTimeout(resolve, 20))

    expect(exitSpy).not.toHaveBeenCalled()
    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('non fatal host')

    errorSpy.mockRestore()
    exitSpy.mockRestore()
  })

  it('reports unhandled rejections without exiting', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    installCrashGuard({ disableMemorySample: true })

    process.emit('unhandledRejection', new Error('promise reject'), Promise.resolve())
    await new Promise((resolve) => setTimeout(resolve, 20))

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('unhandledRejection: promise reject')
    expect(exitSpy).not.toHaveBeenCalled()

    errorSpy.mockRestore()
    exitSpy.mockRestore()
  })

  it('samples memory periodically', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    installCrashGuard({ memorySampleMs: 10 })

    await new Promise((resolve) => setTimeout(resolve, 60))

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('memory sample')
    expect(content).toContain('heapUsed')

    errorSpy.mockRestore()
  })

  it('survives a context provider that throws', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const exitSpy = vi.spyOn(process, 'exit').mockImplementation((() => undefined) as never)
    installCrashGuard({ disableMemorySample: true })
    setCrashContextProvider(() => {
      throw new Error('provider exploded')
    })

    process.emit('uncaughtException', new Error('another boom'))
    await new Promise((resolve) => setTimeout(resolve, 20))

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('another boom')
    expect(content).toContain('provider exploded')

    errorSpy.mockRestore()
    exitSpy.mockRestore()
  })

  it('is idempotent', () => {
    const before = process.listenerCount('uncaughtException')
    installCrashGuard({ disableMemorySample: true })
    installCrashGuard({ disableMemorySample: true })
    expect(process.listenerCount('uncaughtException')).toBe(before + 1)
  })
})
