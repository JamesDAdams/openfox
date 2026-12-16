/**
 * Single-use confirmation tokens for the destructive storage prune.
 *
 * The prune deletes conversations, so it is an operator-only action: the web UI
 * obtains a short-lived token and presents it on the prune POST. Agent tools
 * cannot obtain one (they are blocked from both the confirmation route and the
 * prune route), which keeps an AI session from wiping its own conversation.
 */

export const PRUNE_CONFIRMATION_HEADER = 'x-openfox-prune-confirmation'

export const PRUNE_CONFIRMATION_TTL_MS = 2 * 60 * 1000

export interface PruneConfirmation {
  token: string
  expiresAt: number
}

const tokens = new Map<string, number>()

function pruneExpired(now: number): void {
  for (const [token, expiresAt] of tokens) {
    if (expiresAt <= now) tokens.delete(token)
  }
}

export function issuePruneConfirmation(now = Date.now()): PruneConfirmation {
  pruneExpired(now)
  const token = crypto.randomUUID()
  const expiresAt = now + PRUNE_CONFIRMATION_TTL_MS
  tokens.set(token, expiresAt)
  return { token, expiresAt }
}

/** True when `token` was issued by this process and has not been used yet. */
export function consumePruneConfirmation(token: string, now = Date.now()): boolean {
  pruneExpired(now)
  const expiresAt = tokens.get(token)
  if (expiresAt === undefined) return false
  tokens.delete(token)
  return expiresAt > now
}

export function resetPruneConfirmationsForTests(): void {
  tokens.clear()
}
