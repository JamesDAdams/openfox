import { useLocation } from 'wouter'

export interface SplitLayout {
  openSessionIds: string[]
  focusedSessionId: string | null
}

export const SPLIT_ROUTE = '/split-view'
/** The homepage, kept out of `/` because the split view is the default landing. */
export const HOME_ROUTE = '/home'

const SPLIT_KEY = 'openfox:split'
// Versioned key: the pre-3.13.3 key holds 'columns' for anyone who opened the
// split view, which would keep overriding the new single-pane default.
const LAYOUT_KEY = 'openfox:split:layout:v2'
// Sessions whose pane the user closed on purpose. The auto-open of running
// sessions skips them, otherwise a reload reopens every closed pane.
const CLOSED_KEY = 'openfox:split:closed'

export type SplitLayoutMode = 'single' | 'columns' | 'grid'

/** The root URL renders the split view too, so it counts as split. */
function isSplitLocation(location: string | undefined): boolean {
  return location === SPLIT_ROUTE || location === '/'
}

/** True when the current URL is the split-view route. */
export function isSplitRoute(): boolean {
  if (typeof window === 'undefined') return false
  return isSplitLocation(window.location.pathname)
}

/** Reactive split-route flag: subscribes to wouter's location. */
export function useIsSplit(): boolean {
  const [location] = useLocation()
  return isSplitLocation(location)
}

/** Pane arrangement preference — single pane by default, columns or a 2-up grid. */
export function readSplitLayoutMode(): SplitLayoutMode {
  if (typeof localStorage === 'undefined') return 'columns'
  const stored = localStorage.getItem(LAYOUT_KEY)
  return stored === 'grid' || stored === 'columns' ? stored : 'single'
}

export function writeSplitLayoutMode(mode: SplitLayoutMode) {
  if (typeof localStorage === 'undefined') return
  localStorage.setItem(LAYOUT_KEY, mode)
}

export function readSplitLayout(): SplitLayout | null {
  if (typeof localStorage === 'undefined') return null
  const raw = localStorage.getItem(SPLIT_KEY)
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Partial<SplitLayout>
    if (!Array.isArray(parsed.openSessionIds)) return null
    const openSessionIds = (parsed.openSessionIds as string[]).filter(Boolean)
    const focusedSessionId = typeof parsed.focusedSessionId === 'string' ? parsed.focusedSessionId : null
    return { openSessionIds, focusedSessionId }
  } catch {
    return null
  }
}

export function writeSplitLayout(layout: SplitLayout | null) {
  if (typeof localStorage === 'undefined') return
  if (!layout || layout.openSessionIds.length === 0) {
    localStorage.removeItem(SPLIT_KEY)
    return
  }
  localStorage.setItem(SPLIT_KEY, JSON.stringify(layout))
}

/** Sessions whose pane the user closed explicitly (survives a reload). */
export function readClosedPaneIds(): string[] {
  if (typeof localStorage === 'undefined') return []
  const raw = localStorage.getItem(CLOSED_KEY)
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    return Array.isArray(parsed) ? parsed.filter((v): v is string => typeof v === 'string') : []
  } catch {
    return []
  }
}

export function writeClosedPaneIds(ids: string[]) {
  if (typeof localStorage === 'undefined') return
  if (ids.length === 0) {
    localStorage.removeItem(CLOSED_KEY)
    return
  }
  localStorage.setItem(CLOSED_KEY, JSON.stringify([...new Set(ids)].slice(-500)))
}

/** Forget that a pane was closed: the session is open again. */
export function forgetClosedPane(sessionId: string) {
  const next = readClosedPaneIds().filter((id) => id !== sessionId)
  writeClosedPaneIds(next)
}
