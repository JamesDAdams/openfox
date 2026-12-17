import { useEffect, useRef, useState } from 'react'
import { SETTINGS_KEYS } from '../lib/resources'
import { useSetting } from './useSetting'

/** Hover must be sustained on the edge strip before the peek reveals. */
const HOVER_DELAY_MS = 150

/**
 * Edge-hover reveal for a collapsed sidebar: when the user opted into the
 * setting, a thin strip on the matching screen edge shows the sidebar as a
 * floating overlay until the pointer leaves it. Purely transient — never
 * touches the persisted open/closed state.
 */
export function useEdgePeek(enabled: boolean) {
  const settingOn = useSetting(SETTINGS_KEYS.DISPLAY_SIDEBAR_EDGE_HOVER, 'false').value === 'true'
  const [peeking, setPeeking] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const active = enabled && settingOn

  const clearTimer = () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }

  useEffect(() => {
    if (!active) {
      clearTimer()
      setPeeking(false)
    }
  }, [active])

  useEffect(() => clearTimer, [])

  return {
    active,
    peeking: active && peeking,
    reveal: () => {
      clearTimer()
      timerRef.current = setTimeout(() => setPeeking(true), HOVER_DELAY_MS)
    },
    cancelReveal: clearTimer,
    hide: () => {
      clearTimer()
      setPeeking(false)
    },
  }
}
