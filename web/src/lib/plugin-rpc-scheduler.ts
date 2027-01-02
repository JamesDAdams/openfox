/**
 * Bounds concurrency for passive/background plugin RPCs (`contentSource`,
 * prewarming, badges, live panel refreshes).
 *
 * Browsers cap HTTP/1.1 keep-alive connections at 6 per origin. Without a
 * queue, a plugin tree with dozens of nested zones (e.g. a multi-repo sidebar
 * emitting pipeline zones per repo) fires 50+ simultaneous POST RPCs and
 * starves user actions such as creating or opening sessions.
 *
 * Keeping at most 2 background RPCs in flight permanently leaves 4 browser
 * connections free for interactive requests.
 */

const MAX_CONCURRENT_BACKGROUND_RPCS = 2

interface QueuedTask {
  start: () => void
  cancel: () => void
  signal?: AbortSignal
}

let activeCount = 0
let activeSignal: AbortSignal | undefined
const queue: QueuedTask[] = []

function abortError(): Error {
  if (typeof DOMException === 'function') {
    return new DOMException('The operation was aborted.', 'AbortError')
  }
  const err = new Error('The operation was aborted.')
  err.name = 'AbortError'
  return err
}

function drain(): void {
  while (activeCount < MAX_CONCURRENT_BACKGROUND_RPCS && queue.length > 0) {
    const next = queue.shift()!
    if (next.signal?.aborted) {
      next.cancel()
      continue
    }
    next.start()
  }
}

/**
 * Signal of the background RPC currently being initiated synchronously inside
 * `scheduleBackgroundPluginRpc`, captured by `invokePluginRpc` before its first
 * `await` so callers and test mocks keep the exact 4-argument signature.
 */
export function getActiveBackgroundRpcSignal(): AbortSignal | undefined {
  return activeSignal
}

/**
 * Run a background plugin RPC inside the bounded concurrency pool. Queued tasks
 * whose `signal` aborts before starting are dropped without hitting the network.
 */
export function scheduleBackgroundPluginRpc<T>(fn: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  if (signal?.aborted) return Promise.reject(abortError())

  return new Promise<T>((resolve, reject) => {
    let settled = false
    let released = false

    const release = () => {
      if (released) return
      released = true
      activeCount = Math.max(0, activeCount - 1)
      drain()
    }

    const onAbort = () => {
      const idx = queue.indexOf(task)
      if (idx !== -1) {
        queue.splice(idx, 1)
        if (!settled) {
          settled = true
          reject(abortError())
        }
        return
      }
      // Already active: release slot and reject so unmounted consumers settle immediately.
      if (!settled) {
        settled = true
        reject(abortError())
      }
      release()
    }

    const task: QueuedTask = {
      ...(signal ? { signal } : {}),
      cancel: () => {
        signal?.removeEventListener('abort', onAbort)
        if (!settled) {
          settled = true
          reject(abortError())
        }
      },
      start: () => {
        activeCount += 1
        let promise: Promise<T>
        const prev = activeSignal
        activeSignal = signal
        try {
          promise = fn()
        } catch (err) {
          activeSignal = prev
          signal?.removeEventListener('abort', onAbort)
          if (!settled) {
            settled = true
            reject(err)
          }
          release()
          return
        }
        activeSignal = prev

        promise.then(
          (value) => {
            signal?.removeEventListener('abort', onAbort)
            if (!settled) {
              settled = true
              resolve(value)
            }
            release()
          },
          (err) => {
            signal?.removeEventListener('abort', onAbort)
            if (!settled) {
              settled = true
              reject(err)
            }
            release()
          },
        )
      },
    }

    if (signal) {
      signal.addEventListener('abort', onAbort, { once: true })
    }
    queue.push(task)
    drain()
  })
}

export function resetBackgroundRpcScheduler(): void {
  activeCount = 0
  activeSignal = undefined
  while (queue.length > 0) {
    const task = queue.shift()!
    task.cancel()
  }
}

export function getBackgroundRpcStats(): { active: number; queued: number; maxConcurrent: number } {
  return { active: activeCount, queued: queue.length, maxConcurrent: MAX_CONCURRENT_BACKGROUND_RPCS }
}
