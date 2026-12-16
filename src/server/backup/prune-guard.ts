/**
 * Guards keeping destructive storage pruning out of agent reach.
 *
 * The prune endpoints delete conversations, so they are operator-only. Two
 * independent signals mark a request as agent-originated:
 *  - the `x-openfox-agent-origin` header, injected by in-process agent fetches
 *    (web_fetch) and available to spawned shells through the environment;
 *  - a command-text check that refuses shell/background commands which try to
 *    talk to the prune endpoint directly.
 */

/** Marks a request as coming from an agent tool rather than the operator UI. */
export const AGENT_ORIGIN_HEADER = 'x-openfox-agent-origin'

/** Environment variable set on every shell spawned by an agent tool. */
export const AGENT_ORIGIN_ENV = 'OPENFOX_AGENT_ORIGIN'

/** Endpoint path fragment reserved to the operator. */
export const PRUNE_ENDPOINT_FRAGMENT = '/api/backups/storage/prune'

/** True when a shell command tries to reach the operator-only prune endpoints. */
export function referencesPruneEndpoint(command: string): boolean {
  if (!command.includes('storage/prune')) return false
  return /api\/backups|backups\/storage|localhost|127\.0\.0\.1|\[::1\]/i.test(command)
}

export const PRUNE_NOT_ALLOWED_MESSAGE =
  'Refused: storage pruning (deleting old conversations) is reserved to the operator in Advanced settings. An agent must not delete conversations, including its own.'
