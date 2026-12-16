import { describe, it, expect } from 'vitest'
import { referencesPruneEndpoint } from './prune-guard.js'
import {
  consumePruneConfirmation,
  issuePruneConfirmation,
  resetPruneConfirmationsForTests,
} from './prune-confirmation.js'

describe('referencesPruneEndpoint', () => {
  it('flags curl/node calls to the backups prune endpoint', () => {
    expect(referencesPruneEndpoint('curl -X POST http://localhost:3111/api/backups/storage/prune -d "{}"')).toBe(true)
    expect(referencesPruneEndpoint('curl http://127.0.0.1:3111/api/backups/storage/prune/confirmation')).toBe(true)
    expect(referencesPruneEndpoint('node -e "fetch(\'/api/backups/storage/prune\')"')).toBe(true)
  })

  it('ignores commands that do not target the endpoint', () => {
    expect(referencesPruneEndpoint('git status')).toBe(false)
    expect(referencesPruneEndpoint('grep -rn "storage/prune" src/')).toBe(false)
    expect(referencesPruneEndpoint('npm test')).toBe(false)
  })
})

describe('prune confirmations', () => {
  it('issues a single-use token that expires', () => {
    resetPruneConfirmationsForTests()
    const now = 1_000_000
    const { token, expiresAt } = issuePruneConfirmation(now)
    expect(expiresAt).toBeGreaterThan(now)
    expect(consumePruneConfirmation(token, now)).toBe(true)
    expect(consumePruneConfirmation(token, now)).toBe(false)
  })

  it('rejects an expired token', () => {
    resetPruneConfirmationsForTests()
    const now = 1_000_000
    const { token } = issuePruneConfirmation(now)
    expect(consumePruneConfirmation(token, now + 24 * 60 * 60 * 1000)).toBe(false)
  })
})
