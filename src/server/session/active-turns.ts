import { logger } from '../utils/logger.js'
import { getSetting } from '../db/settings.js'

/**
 * Registry of live agent turns, keyed by session id.
 *
 * Every path that starts a turn (queue processor, WebSocket runner, chat
 * handler, workflow launcher) registers its AbortController here. Two things
 * depend on it:
 *  - the queue processor uses it to tell a genuinely running session from a
 *    stale `sessions.is_running` flag left behind by a turn that died without
 *    cleaning up (it then resets the flag and drains the queue); and
 *  - the idle watchdog uses it to abort a turn that stopped producing events.
 */

interface ActiveTurn {
  controller: AbortController
  startedAt: number
  lastActivityAt: number
  /** Called when the idle watchdog gives up on this turn. */
  onStalled?: () => void
}

const activeTurns = new Map<string, ActiveTurn>()

/** Watchdog defaults: a turn with no event for 15 minutes is considered wedged. */
export const TURN_IDLE_TIMEOUT_DEFAULT_MS = 15 * 60_000
const TURN_IDLE_WATCHDOG_TICK_MS = 30_000
const TURN_IDLE_TIMEOUT_SETTING = 'agent.turnIdleTimeoutMs'

export function registerActiveTurn(
  sessionId: string,
  controller: AbortController,
  now = Date.now(),
  onStalled?: () => void,
): void {
  activeTurns.set(sessionId, {
    controller,
    startedAt: now,
    lastActivityAt: now,
    ...(onStalled ? { onStalled } : {}),
  })
}

export function clearActiveTurn(sessionId: string, controller?: AbortController): void {
  const current = activeTurns.get(sessionId)
  if (!current) return
  if (controller && current.controller !== controller) return
  activeTurns.delete(sessionId)
}

export function hasActiveTurn(sessionId: string): boolean {
  return activeTurns.has(sessionId)
}

/** Session ids with a live turn right now — protected from pruning. */
export function listActiveTurnSessionIds(): string[] {
  return [...activeTurns.keys()]
}

export function getActiveTurn(sessionId: string): { startedAt: number; lastActivityAt: number } | undefined {
  const turn = activeTurns.get(sessionId)
  if (!turn) return undefined
  return { startedAt: turn.startedAt, lastActivityAt: turn.lastActivityAt }
}

/** Record progress on a live turn so the idle watchdog restarts its clock. */
export function touchActiveTurn(sessionId: string, now = Date.now()): void {
  const turn = activeTurns.get(sessionId)
  if (turn) turn.lastActivityAt = now
}

/**
 * Abort turns that have produced no event for longer than `idleMs`.
 *
 * `skip` lets a caller keep a silent-but-legitimate turn alive (e.g. one waiting
 * on the user to answer a question or approve a path confirmation: no events are
 * appended while the human thinks).
 *
 * Returns the session ids that were aborted. Exported for tests and the timer.
 */
export function sweepIdleTurns(idleMs: number, now = Date.now(), skip?: (sessionId: string) => boolean): string[] {
  if (!(idleMs > 0)) return []
  const aborted: string[] = []
  for (const [sessionId, turn] of activeTurns) {
    if (now - turn.lastActivityAt <= idleMs) continue
    if (skip?.(sessionId)) {
      // Still pending on the user: restart its clock so it is not swept next tick
      // (and the real idle timeout only counts active, unattended work).
      turn.lastActivityAt = now
      continue
    }
    logger.warn('Turn idle watchdog: aborting stalled turn', {
      sessionId,
      idleMs: now - turn.lastActivityAt,
      startedAt: new Date(turn.startedAt).toISOString(),
    })
    activeTurns.delete(sessionId)
    try {
      turn.controller.abort(new Error('Turn idle timeout'))
    } catch {
      // Controller may already be aborted
    }
    try {
      turn.onStalled?.()
    } catch (error) {
      logger.warn('Turn idle watchdog recovery hook failed', {
        sessionId,
        error: error instanceof Error ? error.message : String(error),
      })
    }
    aborted.push(sessionId)
  }
  return aborted
}

export function idleTimeoutMs(): number {
  const raw = getSetting(TURN_IDLE_TIMEOUT_SETTING)
  if (raw === null || raw === undefined) return TURN_IDLE_TIMEOUT_DEFAULT_MS
  const parsed = Number(raw)
  if (!Number.isFinite(parsed) || parsed <= 0) return TURN_IDLE_TIMEOUT_DEFAULT_MS
  return parsed
}

/**
 * True when the session is legitimately silent because it is waiting on a human
 * (ask_user question or path confirmation). Wired at the composition root so this
 * module never imports the tool registries (which pull in session/manager).
 */
type IdleSkipPredicate = (sessionId: string) => boolean
let idleSkipPredicate: IdleSkipPredicate | undefined

export function setIdleSkipPredicate(predicate: IdleSkipPredicate | undefined): void {
  idleSkipPredicate = predicate
}

/**
 * Start the periodic idle sweep. Unref'd so it never keeps the process alive.
 * Returns a stop function.
 */
export function startTurnWatchdog(intervalMs = TURN_IDLE_WATCHDOG_TICK_MS): () => void {
  const timer = setInterval(() => {
    try {
      sweepIdleTurns(idleTimeoutMs(), Date.now(), idleSkipPredicate)
    } catch (error) {
      logger.warn('Turn idle watchdog tick failed', {
        error: error instanceof Error ? error.message : String(error),
      })
    }
  }, intervalMs)
  timer.unref?.()
  return () => clearInterval(timer)
}

export function resetActiveTurnsForTests(): void {
  activeTurns.clear()
}
