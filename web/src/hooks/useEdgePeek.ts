import { useEffect, useState } from 'react'
import { SETTINGS_KEYS } from '../lib/resources'
import { useSetting } from './useSetting'

export type EdgePeekSide = 'left' | 'right' | 'split'

const SETTING_KEYS: Record<EdgePeekSide, { enabled: string; percent: string }> = {
  left: {
    enabled: SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER,
    percent: SETTINGS_KEYS.DISPLAY_SIDEBAR_LEFT_EDGE_HOVER_PERCENT,
  },
  right: {
    enabled: SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER,
    percent: SETTINGS_KEYS.DISPLAY_SIDEBAR_RIGHT_EDGE_HOVER_PERCENT,
  },
  split: {
    enabled: SETTINGS_KEYS.DISPLAY_SIDEBAR_SPLIT_EDGE_HOVER,
    percent: SETTINGS_KEYS.DISPLAY_SIDEBAR_SPLIT_EDGE_HOVER_PERCENT,
  },
}

/** Hover zone width as a percentage of the viewport width, clamped to sane bounds. */
export function clampEdgePercent(raw: string): number {
  const n = Number.parseInt(raw, 10)
  if (!Number.isFinite(n)) return 1
  return Math.min(20, Math.max(1, n))
}

/**
 * Edge-hover reveal for a collapsed sidebar: when the user opted into the
 * setting for that side, hovering a strip along the matching screen edge
 * shows the sidebar as a floating overlay until the pointer leaves it. The
 * strip width is a percentage of the viewport width, so a larger value opens
 * the sidebar earlier.
 *
 * Pointer positions at or below the chat composer (the input area at the
 * bottom of the screen) never trigger the strip, so reaching down for the
 * composer does not pop the sidebar.
 *
 * Purely transient — never touches the persisted open/closed state.
 */
export function useEdgePeek(side: EdgePeekSide, enabled: boolean) {
  const keys = SETTING_KEYS[side]
  const settingOn = useSetting(keys.enabled, 'false').value === 'true'
  const percent = clampEdgePercent(useSetting(keys.percent, '1').value)
  const [peeking, setPeeking] = useState(false)
  const active = enabled && settingOn

  useEffect(() => {
    if (!active) setPeeking(false)
  }, [active])

  const onTriggerMouseMove = (e: React.MouseEvent) => {
    const composer = document.querySelector('[data-plugin-zone="composer"]')
    if (composer && e.clientY >= composer.getBoundingClientRect().top) return
    setPeeking(true)
  }

  return {
    active,
    peeking: active && peeking,
    triggerWidth: `${percent}vw`,
    onTriggerMouseMove,
    hide: () => setPeeking(false),
  }
}
