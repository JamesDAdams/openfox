import { describe, expect, it } from 'vitest'
import type { ContextState } from '@shared/types.js'
import { mergeSubAgentContextStates, paneFromSnapshot, type SessionSnapshotData } from './snapshot'
import { emptyPane } from './panes'

function contextState(overrides: Partial<ContextState> = {}): ContextState {
  return {
    currentTokens: 42511,
    maxTokens: 500000,
    compactionCount: 0,
    dangerZone: false,
    canCompact: false,
    dynamicContextChanged: false,
    ...overrides,
  }
}

describe('paneFromSnapshot sub-agent context states', () => {
  it('restores the server-folded context state of a finished sub-agent', () => {
    const data = {
      session: { id: 'session-1' },
      contextState: contextState({ currentTokens: 1000 }),
      subAgentContextStates: { 'verifier-run-1': contextState() },
    } as unknown as SessionSnapshotData

    const pane = paneFromSnapshot(emptyPane(), data, null)

    expect(pane.subAgentContextStates['verifier-run-1']?.currentTokens).toBe(42511)
  })

  it('keeps live-streamed sub-agent context values over a stale snapshot', () => {
    const prior = {
      ...emptyPane(),
      subAgentContextStates: { 'verifier-run-1': contextState({ currentTokens: 47000 }) },
    }
    const data = {
      session: { id: 'session-1' },
      subAgentContextStates: {
        'verifier-run-1': contextState({ currentTokens: 42511 }),
        'code-reviewer-run-1': contextState({ currentTokens: 12000 }),
      },
    } as unknown as SessionSnapshotData

    const pane = paneFromSnapshot(prior, data, null)

    expect(pane.subAgentContextStates['verifier-run-1']?.currentTokens).toBe(47000)
    expect(pane.subAgentContextStates['code-reviewer-run-1']?.currentTokens).toBe(12000)
  })

  it('caps the retained per-sub-agent context states, dropping the oldest runs', () => {
    const many = Object.fromEntries(
      Array.from({ length: 60 }, (_, i) => [`run-${i}`, contextState({ currentTokens: 1000 + i })]),
    )

    const merged = mergeSubAgentContextStates({}, many)
    const keys = Object.keys(merged)

    expect(keys).toHaveLength(50)
    expect(keys).not.toContain('run-0')
    expect(keys[keys.length - 1]).toBe('run-59')
  })
})
