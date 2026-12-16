import { describe, expect, it, beforeEach, vi } from 'vitest'
import {
  TURN_IDLE_TIMEOUT_DEFAULT_MS,
  clearActiveTurn,
  getActiveTurn,
  hasActiveTurn,
  registerActiveTurn,
  resetActiveTurnsForTests,
  sweepIdleTurns,
  touchActiveTurn,
} from './active-turns.js'

describe('active turns registry', () => {
  beforeEach(() => {
    resetActiveTurnsForTests()
  })

  it('tracks a live turn and forgets it when cleared', () => {
    const controller = new AbortController()
    registerActiveTurn('s1', controller)
    expect(hasActiveTurn('s1')).toBe(true)
    expect(getActiveTurn('s1')).toBeDefined()

    clearActiveTurn('s1', controller)
    expect(hasActiveTurn('s1')).toBe(false)
  })

  it('does not clear a turn when the controller does not match', () => {
    const controller = new AbortController()
    registerActiveTurn('s1', controller)

    clearActiveTurn('s1', new AbortController())
    expect(hasActiveTurn('s1')).toBe(true)
  })

  it('sweep aborts a turn that produced no event within the idle timeout', () => {
    const controller = new AbortController()
    registerActiveTurn('stalled', controller, 1000)

    const aborted = sweepIdleTurns(60_000, 1000 + 60_001)

    expect(aborted).toEqual(['stalled'])
    expect(controller.signal.aborted).toBe(true)
    expect(hasActiveTurn('stalled')).toBe(false)
  })

  it('sweep leaves a turn that emitted an event recently alone', () => {
    const controller = new AbortController()
    registerActiveTurn('busy', controller, 1000)
    touchActiveTurn('busy', 1000 + 59_000)

    const aborted = sweepIdleTurns(60_000, 1000 + 60_001)

    expect(aborted).toEqual([])
    expect(controller.signal.aborted).toBe(false)
    expect(hasActiveTurn('busy')).toBe(true)
  })

  it('sweep is a no-op for non-positive thresholds', () => {
    const controller = new AbortController()
    registerActiveTurn('s1', controller, 0)
    expect(sweepIdleTurns(0, 1_000_000)).toEqual([])
    expect(controller.signal.aborted).toBe(false)
  })

  it('has a sane default idle timeout', () => {
    expect(TURN_IDLE_TIMEOUT_DEFAULT_MS).toBeGreaterThanOrEqual(60_000)
  })

  it('watchdog abort is observable by the turn signal', () => {
    const controller = new AbortController()
    const listener = vi.fn()
    controller.signal.addEventListener('abort', listener)
    registerActiveTurn('s2', controller, 0)

    sweepIdleTurns(1, 2)

    expect(listener).toHaveBeenCalled()
  })

  it('skips a turn that is waiting on the user and restarts its clock', () => {
    const controller = new AbortController()
    registerActiveTurn('waiting', controller, 0)

    const aborted = sweepIdleTurns(1, 1000, (id) => id === 'waiting')

    expect(aborted).toEqual([])
    expect(hasActiveTurn('waiting')).toBe(true)
    expect(controller.signal.aborted).toBe(false)
    // The clock was restarted: it is not swept at that same timestamp again.
    expect(getActiveTurn('waiting')?.lastActivityAt).toBe(1000)
    expect(sweepIdleTurns(1, 1000, () => false)).toEqual([])
  })
})
