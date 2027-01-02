import { useEffect, useMemo, useRef, useState } from 'react'
import { useSetting } from '../hooks/useSetting'
import { preloadSpeechModel, useSpeechToText } from '../hooks/useSpeechToText'
import { SETTINGS_KEYS } from '../lib/resources'
import { DEFAULT_GLOBAL_SHORTCUT, parseShortcutsList } from '../lib/speech/config'

interface GlobalSpeechBridgeProps {
  enabled: boolean
}

/**
 * Coordinates two app-wide Speech-to-Text behaviors:
 * 1. Preloads the tinyasr model at startup when `speech.loadMode === 'onStartup'`.
 * 2. In OpenFox Desktop, registers the global shortcuts, streams live partial
 *    transcripts to the floating dictation overlay, and forwards the final
 *    transcript so Electron copies it to the clipboard and pastes it into the
 *    previously focused input.
 */
export function GlobalSpeechBridge({ enabled }: GlobalSpeechBridgeProps) {
  const speechBridge = typeof window !== 'undefined' ? window.openfoxDesktop?.speech : undefined
  const languageSetting = useSetting(SETTINGS_KEYS.SPEECH_LANGUAGE, 'auto', enabled)
  const loadModeSetting = useSetting(SETTINGS_KEYS.SPEECH_LOAD_MODE, 'onClick', enabled)
  const globalEnabledSetting = useSetting(SETTINGS_KEYS.SPEECH_GLOBAL_ENABLED, 'false', enabled)
  const globalShortcutsSetting = useSetting(
    SETTINGS_KEYS.SPEECH_GLOBAL_SHORTCUTS,
    JSON.stringify([DEFAULT_GLOBAL_SHORTCUT]),
    enabled,
  )

  const shortcuts = useMemo(() => parseShortcutsList(globalShortcutsSetting.value), [globalShortcutsSetting.value])
  const [partial, setPartial] = useState('')
  const preloadedForRef = useRef<string | null>(null)

  const { state, toggle } = useSpeechToText({
    onTranscript: (text) => {
      setPartial('')
      if (speechBridge) {
        void speechBridge.finish({ text })
      }
    },
    onPartial: (text) => {
      setPartial(text)
    },
    onError: (msg) => {
      if (!speechBridge) return
      if (msg) {
        speechBridge.updateOverlay({ active: true, text: msg, state: 'error' })
        window.setTimeout(() => {
          void speechBridge.finish({ text: '' })
        }, 1400)
      }
    },
  })

  // Preload model on startup when configured
  useEffect(() => {
    if (!enabled || loadModeSetting.value !== 'onStartup') return
    const key = languageSetting.value || 'auto'
    if (preloadedForRef.current === key) return
    preloadedForRef.current = key
    void preloadSpeechModel(key).catch(() => {
      preloadedForRef.current = null
    })
  }, [enabled, loadModeSetting.value, languageSetting.value])

  // Sync global shortcut config to OpenFox Desktop main process
  useEffect(() => {
    if (!enabled || !speechBridge) return
    void speechBridge.syncSettings({
      enabled: globalEnabledSetting.value === 'true',
      shortcuts,
    })
  }, [enabled, speechBridge, globalEnabledSetting.value, shortcuts])

  // Listen to global shortcut toggles from OpenFox Desktop
  const toggleRef = useRef(toggle)
  toggleRef.current = toggle
  useEffect(() => {
    if (!speechBridge) return
    return speechBridge.onToggle(() => {
      toggleRef.current()
    })
  }, [speechBridge])

  // Stream live overlay state to OpenFox Desktop
  useEffect(() => {
    if (!speechBridge) return
    if (state === 'idle') return
    speechBridge.updateOverlay({ active: true, text: partial, state })
  }, [speechBridge, state, partial])

  return null
}
