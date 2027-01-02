import { EventEmitter } from 'node:events'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { ChildProcess } from 'node:child_process'
import { setLogFile } from '../server/utils/log-file.js'
import { RESTART_EXIT_CODE } from '../server/utils/self-restart.js'
import { MAX_CONSECUTIVE_CRASHES, runSupervisor } from './supervisor.js'

class FakeChild extends EventEmitter {
  killed = false
  kill = vi.fn()
}

function makeFakeChildren() {
  const children: FakeChild[] = []
  const spawnChild = vi.fn(() => {
    const child = new FakeChild()
    children.push(child)
    return child as unknown as ChildProcess
  })
  return { children, spawnChild }
}

describe('runSupervisor', () => {
  let dir: string
  let logPath: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'openfox-supervisor-'))
    logPath = join(dir, 'openfox.log')
    setLogFile(logPath)
  })

  afterEach(async () => {
    setLogFile(undefined)
    vi.useRealTimers()
    await rm(dir, { recursive: true, force: true })
  })

  it('exits with 0 and does not relaunch after a clean shutdown', async () => {
    const { children, spawnChild } = makeFakeChildren()
    const promise = runSupervisor({ script: '/x/cli.js', args: [], spawnChild })

    children[0]!.emit('exit', 0, null)
    await expect(promise).resolves.toBe(0)
    expect(spawnChild).toHaveBeenCalledTimes(1)
  })

  it('relaunches after an abnormal exit', async () => {
    vi.useFakeTimers()
    const { children, spawnChild } = makeFakeChildren()
    const promise = runSupervisor({ script: '/x/cli.js', args: [], spawnChild })

    expect(spawnChild).toHaveBeenCalledTimes(1)
    children[0]!.emit('exit', 1, null)

    await vi.advanceTimersByTimeAsync(1_000)
    expect(spawnChild).toHaveBeenCalledTimes(2)

    children[1]!.emit('exit', 0, null)
    await expect(promise).resolves.toBe(0)

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('[BACKOFF] supervisor relaunch #1')
    expect(content).toContain('exit=1')
  })

  it('gives up after too many consecutive crashes', async () => {
    vi.useFakeTimers()
    const { children, spawnChild } = makeFakeChildren()
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const promise = runSupervisor({ script: '/x/cli.js', args: [], spawnChild })

    for (let i = 0; i < MAX_CONSECUTIVE_CRASHES; i++) {
      children[i]!.emit('exit', 1, null)
      if (i < MAX_CONSECUTIVE_CRASHES - 1) await vi.advanceTimersByTimeAsync(30_000)
    }

    await expect(promise).resolves.toBe(1)
    // Initial launch + one relaunch per crash, up to the limit.
    expect(spawnChild).toHaveBeenCalledTimes(MAX_CONSECUTIVE_CRASHES)
    expect(errorSpy).toHaveBeenCalledWith(expect.stringContaining('giving up'))

    const content = await readFile(logPath, 'utf8')
    expect(content).toContain('exit=1')
    errorSpy.mockRestore()
  })

  it('relaunches at once on the update-restart exit code without reopening the browser', async () => {
    vi.useFakeTimers()
    const { children, spawnChild } = makeFakeChildren()
    const promise = runSupervisor({ script: '/x/cli.js', args: ['--port', '10369'], spawnChild })

    expect(spawnChild).toHaveBeenNthCalledWith(1, '/x/cli.js', ['--port', '10369'])
    children[0]!.emit('exit', RESTART_EXIT_CODE, null)
    await vi.advanceTimersByTimeAsync(200)
    expect(spawnChild).toHaveBeenCalledTimes(2)
    expect(spawnChild).toHaveBeenNthCalledWith(2, '/x/cli.js', ['--port', '10369', '--no-browser'])

    // A second update restart must not stack duplicate --no-browser flags.
    children[1]!.emit('exit', RESTART_EXIT_CODE, null)
    await vi.advanceTimersByTimeAsync(200)
    expect(spawnChild).toHaveBeenNthCalledWith(3, '/x/cli.js', ['--port', '10369', '--no-browser'])

    children[2]!.emit('exit', 0, null)
    await expect(promise).resolves.toBe(0)
  })

  it('forwards SIGINT to the child and stops relaunching', async () => {
    const { children, spawnChild } = makeFakeChildren()
    const promise = runSupervisor({ script: '/x/cli.js', args: [], spawnChild })

    process.emit('SIGINT', 'SIGINT')
    expect(children[0]!.kill).toHaveBeenCalledWith('SIGINT')

    children[0]!.emit('exit', null, 'SIGINT')
    await expect(promise).resolves.toBe(1)
    expect(spawnChild).toHaveBeenCalledTimes(1)

    process.removeAllListeners('SIGINT')
  })
})
