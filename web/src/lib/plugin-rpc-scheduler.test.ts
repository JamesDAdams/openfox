import { describe, it, expect, beforeEach, vi } from 'vitest'
import {
  getActiveBackgroundRpcSignal,
  getBackgroundRpcStats,
  resetBackgroundRpcScheduler,
  scheduleBackgroundPluginRpc,
} from './plugin-rpc-scheduler'

function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

describe('plugin-rpc-scheduler', () => {
  beforeEach(() => {
    resetBackgroundRpcScheduler()
  })

  it('caps concurrent background RPCs at 2 and drains queued tasks in order', async () => {
    let active = 0
    let maxActive = 0
    const started: number[] = []
    const gates = Array.from({ length: 6 }, () => deferred<number>())

    const promises = gates.map((gate, idx) =>
      scheduleBackgroundPluginRpc(() => {
        active += 1
        maxActive = Math.max(maxActive, active)
        started.push(idx)
        return gate.promise.finally(() => {
          active -= 1
        })
      }),
    )

    expect(started).toEqual([0, 1])
    expect(getBackgroundRpcStats()).toEqual({ active: 2, queued: 4, maxConcurrent: 2 })

    gates[0]!.resolve(0)
    await promises[0]
    expect(started).toEqual([0, 1, 2])

    gates[1]!.resolve(1)
    await promises[1]
    expect(started).toEqual([0, 1, 2, 3])

    for (let i = 2; i < gates.length; i += 1) {
      gates[i]!.resolve(i)
    }
    const results = await Promise.all(promises)
    expect(results).toEqual([0, 1, 2, 3, 4, 5])
    expect(maxActive).toBe(2)
    expect(getBackgroundRpcStats()).toEqual({ active: 0, queued: 0, maxConcurrent: 2 })
  })

  it('drops aborted queued tasks without invoking them', async () => {
    const g0 = deferred<string>()
    const g1 = deferred<string>()
    const c2 = new AbortController()
    const fn2 = vi.fn(() => Promise.resolve('never'))

    const p0 = scheduleBackgroundPluginRpc(() => g0.promise)
    const p1 = scheduleBackgroundPluginRpc(() => g1.promise)
    const p2 = scheduleBackgroundPluginRpc(fn2, c2.signal)

    c2.abort()
    await expect(p2).rejects.toMatchObject({ name: 'AbortError' })
    expect(fn2).not.toHaveBeenCalled()

    g0.resolve('a')
    g1.resolve('b')
    await expect(Promise.all([p0, p1])).resolves.toEqual(['a', 'b'])
  })

  it('exposes the AbortSignal synchronously to the scheduled function and frees slot on abort', async () => {
    const c0 = new AbortController()
    const g0 = deferred<string>()
    const g1 = deferred<string>()
    const fn2 = vi.fn(() => Promise.resolve('third'))
    let capturedSignal: AbortSignal | undefined

    const p0 = scheduleBackgroundPluginRpc(() => {
      capturedSignal = getActiveBackgroundRpcSignal()
      return g0.promise
    }, c0.signal)
    const p1 = scheduleBackgroundPluginRpc(() => g1.promise)
    const p2 = scheduleBackgroundPluginRpc(fn2)

    expect(capturedSignal).toBe(c0.signal)
    expect(getActiveBackgroundRpcSignal()).toBeUndefined()
    expect(fn2).not.toHaveBeenCalled()

    c0.abort()
    await expect(p0).rejects.toMatchObject({ name: 'AbortError' })
    await expect(p2).resolves.toBe('third')
    expect(fn2).toHaveBeenCalledTimes(1)

    g1.resolve('second')
    await expect(p1).resolves.toBe('second')
  })
})
