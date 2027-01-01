import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const mockSpawn = vi.fn()

vi.mock('node:child_process', () => ({
  spawn: (...args: unknown[]) => mockSpawn(...args),
}))

import { isServiceMode, isSupervised, respawnSelf, setRestartHandler, triggerRestart } from './self-restart.js'

describe('self-restart', () => {
  beforeEach(() => {
    mockSpawn.mockReset()
    mockSpawn.mockReturnValue({ unref: vi.fn() })
    setRestartHandler(null)
    vi.useFakeTimers()
  })

  afterEach(() => {
    delete process.env['OPENFOX_SERVICE']
    vi.useRealTimers()
  })

  it('respawnSelf spawns a detached copy of the same CLI without a browser', () => {
    respawnSelf()
    expect(mockSpawn).toHaveBeenCalledTimes(1)
    const [cmd, args, opts] = mockSpawn.mock.calls[0] as [string, string[], { detached: boolean; stdio: string }]
    expect(cmd).toBe(process.execPath)
    expect(args).toEqual([...process.execArgv, process.argv[1], ...process.argv.slice(2), '--no-browser'])
    expect(opts.detached).toBe(true)
  })

  it('does not stack --no-browser across chained restarts', () => {
    const saved = process.argv
    process.argv = [...saved, '--no-browser']
    try {
      respawnSelf()
    } finally {
      process.argv = saved
    }
    const args = (mockSpawn.mock.calls[0] as [string, string[]])[1]
    expect(args.filter((a) => a === '--no-browser')).toHaveLength(1)
  })

  it('non-service install: asks the server to shut down with restart=true', () => {
    const shutdown = vi.fn()
    setRestartHandler(shutdown)
    triggerRestart()
    expect(mockSpawn).not.toHaveBeenCalled()
    expect(shutdown).not.toHaveBeenCalled()
    vi.advanceTimersByTime(200)
    expect(shutdown).toHaveBeenCalledWith(true)
  })

  it('service install: hands over to "openfox service restart"', () => {
    process.env['OPENFOX_SERVICE'] = 'true'
    const shutdown = vi.fn()
    setRestartHandler(shutdown)
    triggerRestart()
    expect(mockSpawn).toHaveBeenCalledWith(
      'openfox service restart',
      expect.objectContaining({ detached: true, shell: true }),
    )
    vi.advanceTimersByTime(1_000)
    expect(shutdown).not.toHaveBeenCalled()
  })

  it('a second restart request while one is pending is ignored (no double shutdown)', () => {
    const shutdown = vi.fn()
    setRestartHandler(shutdown)
    triggerRestart()
    triggerRestart()
    vi.advanceTimersByTime(500)
    expect(shutdown).toHaveBeenCalledTimes(1)
  })

  it('isServiceMode follows OPENFOX_SERVICE', () => {
    expect(isServiceMode()).toBe(false)
    process.env['OPENFOX_SERVICE'] = 'true'
    expect(isServiceMode()).toBe(true)
  })

  it('respawnSelf strips stale OPENFOX_SUPERVISED so the detached copy supervises cleanly', () => {
    process.env['OPENFOX_SUPERVISED'] = '1'
    try {
      respawnSelf()
    } finally {
      delete process.env['OPENFOX_SUPERVISED']
    }
    const opts = (mockSpawn.mock.calls[0] as [string, string[], { env?: Record<string, string | undefined> }])[2]
    expect(opts.env?.['OPENFOX_SUPERVISED']).toBeUndefined()
  })

  it('isSupervised follows OPENFOX_SUPERVISED', () => {
    expect(isSupervised()).toBe(false)
    process.env['OPENFOX_SUPERVISED'] = '1'
    try {
      expect(isSupervised()).toBe(true)
    } finally {
      delete process.env['OPENFOX_SUPERVISED']
    }
  })
})
