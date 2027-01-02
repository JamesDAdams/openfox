import { useCallback, useEffect, useMemo, useState } from 'react'
import { useT } from '../../../hooks/useT'
import { useSetting } from '../../../hooks/useSetting'
import { SETTINGS_KEYS, setSetting } from '../../../lib/resources'
import { Toggle } from '../../shared/Toggle'
import { Button } from '../../shared/Button'
import {
  DEFAULT_GLOBAL_SHORTCUT,
  LAST_LANG_STORAGE_KEY,
  getAvailableSpeechLanguages,
  isPreferredMicConnected,
  keyboardEventToAccelerator,
  parseDevicePriorityList,
  parseShortcutsList,
  resolveSpeechModelInfo,
  type SpeechDevicePreference,
} from '../../../lib/speech/config'
import { loadModel } from '../../../lib/speech/tinyasr'

interface EnumeratedMic {
  deviceId: string
  label: string
  kind: string
}

function readLastDetectedLang(): string {
  try {
    return localStorage.getItem(LAST_LANG_STORAGE_KEY) || 'en'
  } catch {
    return 'en'
  }
}

export function SpeechToTextTab() {
  const t = useT()
  const micButton = useSetting(SETTINGS_KEYS.DISPLAY_MIC_BUTTON, 'true')
  const languageSetting = useSetting(SETTINGS_KEYS.SPEECH_LANGUAGE, 'auto')
  const loadModeSetting = useSetting(SETTINGS_KEYS.SPEECH_LOAD_MODE, 'onClick')
  const devicesSetting = useSetting(SETTINGS_KEYS.SPEECH_INPUT_DEVICES, '[]')
  const globalEnabledSetting = useSetting(SETTINGS_KEYS.SPEECH_GLOBAL_ENABLED, 'false')
  const globalShortcutsSetting = useSetting(
    SETTINGS_KEYS.SPEECH_GLOBAL_SHORTCUTS,
    JSON.stringify([DEFAULT_GLOBAL_SHORTCUT]),
  )

  const [availableMics, setAvailableMics] = useState<EnumeratedMic[]>([])
  const [micError, setMicError] = useState<string | null>(null)
  const [preloading, setPreloading] = useState(false)
  const [preloadStatus, setPreloadStatus] = useState<string | null>(null)
  const [recordingShortcut, setRecordingShortcut] = useState(false)
  const [manualShortcut, setManualShortcut] = useState('')
  const [shortcutErrors, setShortcutErrors] = useState<Array<{ shortcut: string; error: string }>>([])
  const [disabledMics, setDisabledMics] = useState<SpeechDevicePreference[]>([])

  const speechBridge = typeof window !== 'undefined' ? window.openfoxDesktop?.speech : undefined
  const languages = useMemo(() => getAvailableSpeechLanguages(), [])
  const currentModelInfo = resolveSpeechModelInfo(languageSetting.value, readLastDetectedLang())
  const priorityList = useMemo(() => parseDevicePriorityList(devicesSetting.value), [devicesSetting.value])
  const shortcuts = useMemo(() => parseShortcutsList(globalShortcutsSetting.value), [globalShortcutsSetting.value])

  const refreshMics = useCallback(
    async (requestPermission = false) => {
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
        setMicError(
          t({ en: 'Audio devices cannot be enumerated in this browser.', fr: 'Périphériques audio non disponibles.' }),
        )
        return
      }
      setMicError(null)
      try {
        if (requestPermission && navigator.mediaDevices.getUserMedia) {
          const temp = await navigator.mediaDevices.getUserMedia({ audio: true })
          temp.getTracks().forEach((track) => track.stop())
        }
        const list = await navigator.mediaDevices.enumerateDevices()
        const inputs = list
          .filter((d) => d.kind === 'audioinput')
          .map((d, idx) => ({
            deviceId: d.deviceId,
            label: d.label || `${t({ en: 'Microphone', fr: 'Microphone' })} ${idx + 1}`,
            kind: d.kind,
          }))
        setAvailableMics(inputs)
      } catch (err) {
        setMicError(err instanceof Error ? err.message : String(err))
      }
    },
    [t],
  )

  useEffect(() => {
    void refreshMics(false)
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return
    const handler = () => void refreshMics(false)
    navigator.mediaDevices.addEventListener('devicechange', handler)
    return () => navigator.mediaDevices.removeEventListener('devicechange', handler)
  }, [refreshMics])

  const savePriorityList = (next: SpeechDevicePreference[]) => {
    void setSetting(SETTINGS_KEYS.SPEECH_INPUT_DEVICES, JSON.stringify(next))
  }

  const addDeviceToPriority = (mic: SpeechDevicePreference) => {
    setDisabledMics((prev) => prev.filter((d) => d.deviceId !== mic.deviceId))
    if (priorityList.some((d) => d.deviceId === mic.deviceId)) return
    savePriorityList([...priorityList, { deviceId: mic.deviceId, label: mic.label }])
  }

  const moveDevice = (index: number, delta: -1 | 1) => {
    const target = index + delta
    if (target < 0 || target >= priorityList.length) return
    const next = [...priorityList]
    const [moved] = next.splice(index, 1)
    if (!moved) return
    next.splice(target, 0, moved)
    savePriorityList(next)
  }

  const removeDevice = (pref: SpeechDevicePreference) => {
    savePriorityList(priorityList.filter((d) => d.deviceId !== pref.deviceId))
    setDisabledMics((prev) => (prev.some((d) => d.deviceId === pref.deviceId) ? prev : [...prev, pref]))
  }

  const handlePreloadNow = async () => {
    setPreloading(true)
    setPreloadStatus(null)
    try {
      await loadModel(currentModelInfo.model)
      setPreloadStatus(
        t({ en: 'Model {{model}} loaded.', fr: 'Modèle {{model}} chargé.' }, { model: currentModelInfo.model }),
      )
    } catch (err) {
      setPreloadStatus(err instanceof Error ? err.message : String(err))
    } finally {
      setPreloading(false)
    }
  }

  const saveShortcuts = async (next: string[], enabled = globalEnabledSetting.value === 'true') => {
    void setSetting(SETTINGS_KEYS.SPEECH_GLOBAL_SHORTCUTS, JSON.stringify(next))
    if (speechBridge) {
      const result = await speechBridge.syncSettings({ enabled, shortcuts: next })
      setShortcutErrors(result.failed)
    }
  }

  const addShortcut = (raw: string) => {
    const trimmed = raw.trim()
    if (!trimmed || shortcuts.includes(trimmed)) return
    void saveShortcuts([...shortcuts, trimmed])
    setManualShortcut('')
  }

  const removeShortcut = (shortcut: string) => {
    void saveShortcuts(shortcuts.filter((s) => s !== shortcut))
  }

  useEffect(() => {
    if (!recordingShortcut) return
    const onKeyDown = (event: KeyboardEvent) => {
      event.preventDefault()
      event.stopPropagation()
      const accel = keyboardEventToAccelerator(event)
      if (!accel) {
        if (!['Meta', 'Control', 'Alt', 'Shift'].includes(event.key)) {
          setRecordingShortcut(false)
          setShortcutErrors([
            {
              shortcut: event.key,
              error: t({
                en: 'Unsupported key for global shortcuts (use ASCII keys like Alt+Space, Cmd+Shift+D, or F8).',
                fr: 'Touche non supportée pour les raccourcis globaux (utilisez des touches ASCII comme Alt+Space, Cmd+Shift+D ou F8).',
              }),
            },
          ])
        }
        return
      }
      setRecordingShortcut(false)
      setShortcutErrors([])
      addShortcut(accel)
    }
    window.addEventListener('keydown', onKeyDown, true)
    return () => window.removeEventListener('keydown', onKeyDown, true)
  })

  const unlistedMics = availableMics.filter(
    (mic) =>
      !priorityList.some((p) => p.deviceId === mic.deviceId) && !disabledMics.some((d) => d.deviceId === mic.deviceId),
  )

  return (
    <div className="space-y-6" data-testid="speech-settings-tab">
      <div>
        <h3 className="text-sm font-medium text-text-primary mb-1">
          {t({ en: 'Speech to Text', fr: 'Dictée vocale (Speech to Text)' })}
        </h3>
        <p className="text-sm text-text-muted">
          {t({
            en: 'Local on-device speech recognition powered by tinyasr (WebAssembly).',
            fr: 'Reconnaissance vocale locale sur votre appareil propulsée par tinyasr (WebAssembly).',
          })}
        </p>
      </div>

      {/* Active model card */}
      <div className="rounded-lg border border-border bg-bg-primary p-4 flex items-center justify-between gap-4">
        <div className="space-y-1">
          <div className="text-xs text-text-muted uppercase tracking-wide">
            {t({ en: 'Active Model', fr: 'Modèle actif' })}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-mono font-medium text-text-primary">{currentModelInfo.model}</span>
            <span className="text-[11px] px-1.5 py-0.5 rounded bg-bg-tertiary text-text-secondary border border-border">
              {currentModelInfo.mode === 'auto'
                ? t({ en: 'Auto-detect', fr: 'Détection auto' })
                : `${t({ en: 'Forced', fr: 'Forcé' })}: ${currentModelInfo.language}`}
            </span>
          </div>
          {preloadStatus && <p className="text-xs text-text-muted">{preloadStatus}</p>}
        </div>
        <Button variant="secondary" size="sm" onClick={() => void handlePreloadNow()} disabled={preloading}>
          {preloading
            ? t({ en: 'Loading…', fr: 'Chargement…' })
            : t({ en: 'Preload now', fr: 'Précharger maintenant' })}
        </Button>
      </div>

      {/* Mic button toggle */}
      <div className="flex items-center justify-between gap-4">
        <div>
          <div className="text-sm font-medium text-text-primary">
            {t({ en: 'Microphone button in composer', fr: 'Bouton microphone dans la zone de saisie' })}
          </div>
          <p className="text-xs text-text-muted">
            {t({
              en: 'Show the dictation microphone button inside OpenFox chats.',
              fr: 'Afficher le bouton microphone dans les conversations OpenFox.',
            })}
          </p>
        </div>
        <Toggle
          enabled={micButton.value === 'true'}
          onClick={() =>
            void setSetting(SETTINGS_KEYS.DISPLAY_MIC_BUTTON, micButton.value === 'true' ? 'false' : 'true')
          }
        />
      </div>

      {/* Language selection */}
      <div>
        <label htmlFor="speech-language-select" className="block text-sm font-medium text-text-primary mb-1">
          {t({ en: 'Recognition language', fr: 'Langue de reconnaissance' })}
        </label>
        <p className="text-xs text-text-muted mb-2">
          {t({
            en: 'Auto-detect detects spoken language automatically. You can also force a language independent from OpenFox UI language.',
            fr: 'Par défaut, la langue parlée est détectée automatiquement. Vous pouvez aussi forcer une langue différente de celle d’OpenFox.',
          })}
        </p>
        <select
          id="speech-language-select"
          value={languageSetting.value || 'auto'}
          onChange={(e) => void setSetting(SETTINGS_KEYS.SPEECH_LANGUAGE, e.target.value)}
          className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
        >
          <option value="auto">
            {t({ en: 'Auto-detect language (default)', fr: 'Détection automatique (par défaut)' })}
          </option>
          {languages.map((lang) => (
            <option key={lang.code} value={lang.code}>
              {`${lang.label} (${lang.code}) — ${lang.model}`}
            </option>
          ))}
        </select>
      </div>

      {/* Load mode */}
      <div>
        <label htmlFor="speech-load-mode" className="block text-sm font-medium text-text-primary mb-1">
          {t({ en: 'Model loading', fr: 'Chargement du modèle' })}
        </label>
        <p className="text-xs text-text-muted mb-2">
          {t({
            en: 'Choose whether to load tinyasr lazily on first click or preload it when OpenFox starts.',
            fr: 'Choisissez de charger le modèle uniquement au clic sur le micro ou dès le lancement d’OpenFox.',
          })}
        </p>
        <select
          id="speech-load-mode"
          value={loadModeSetting.value === 'onStartup' ? 'onStartup' : 'onClick'}
          onChange={(e) => void setSetting(SETTINGS_KEYS.SPEECH_LOAD_MODE, e.target.value)}
          className="w-full px-3 py-2 text-sm bg-bg-primary border border-border rounded-lg text-text-primary focus:outline-none focus:ring-2 focus:ring-accent-primary"
        >
          <option value="onClick">
            {t({
              en: 'On microphone click (faster startup)',
              fr: 'Au clic sur le micro (démarrage plus rapide)',
            })}
          </option>
          <option value="onStartup">
            {t({
              en: 'On OpenFox startup (instant dictation)',
              fr: 'Au lancement d’OpenFox (dictée instantanée)',
            })}
          </option>
        </select>
      </div>

      {/* Input device priority */}
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h4 className="text-sm font-medium text-text-primary">
              {t({ en: 'Input device priority', fr: 'Priorité des microphones' })}
            </h4>
            <p className="text-xs text-text-muted">
              {t({
                en: 'OpenFox picks the highest-priority connected microphone. Unplugged devices stay listed in gray.',
                fr: 'OpenFox utilise le micro connecté le plus prioritaire. Les micros débranchés restent affichés en gris.',
              })}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <Button variant="secondary" size="sm" onClick={() => void refreshMics(true)}>
              {t({ en: 'Refresh', fr: 'Actualiser' })}
            </Button>
          </div>
        </div>

        {micError && <p className="text-xs text-accent-error">{micError}</p>}

        {priorityList.length > 0 && (
          <div className="space-y-1.5" data-testid="speech-priority-list">
            {priorityList.map((pref, index) => {
              const connected = isPreferredMicConnected(pref, availableMics)
              return (
                <div
                  key={pref.deviceId}
                  className={`flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-bg-primary ${
                    connected ? 'text-text-primary' : 'opacity-50 text-text-muted'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-mono text-text-muted w-5 shrink-0">{`#${index + 1}`}</span>
                    <span className="text-sm truncate">{pref.label}</span>
                    {!connected && (
                      <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-tertiary border border-border text-text-muted shrink-0">
                        {t({ en: 'Unplugged', fr: 'Débranché' })}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => moveDevice(index, -1)}
                      disabled={index === 0}
                      className="px-1.5 py-0.5 text-xs rounded hover:bg-bg-tertiary disabled:opacity-30"
                      aria-label={t({ en: 'Move up', fr: 'Monter' })}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      onClick={() => moveDevice(index, 1)}
                      disabled={index === priorityList.length - 1}
                      className="px-1.5 py-0.5 text-xs rounded hover:bg-bg-tertiary disabled:opacity-30"
                      aria-label={t({ en: 'Move down', fr: 'Descendre' })}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      onClick={() => removeDevice(pref)}
                      className="px-1.5 py-0.5 text-xs rounded hover:bg-bg-tertiary text-text-muted hover:text-accent-error"
                      aria-label={t({ en: 'Remove', fr: 'Retirer' })}
                    >
                      ×
                    </button>
                  </div>
                </div>
              )
            })}
          </div>
        )}

        {(disabledMics.length > 0 || unlistedMics.length > 0) && (
          <div className="space-y-1.5">
            <div className="text-xs text-text-muted">
              {disabledMics.length > 0
                ? t({ en: 'Disabled / Available microphones', fr: 'Microphones désactivés / disponibles' })
                : t({ en: 'Detected microphones', fr: 'Microphones détectés' })}
            </div>
            {disabledMics.map((mic) => (
              <div
                key={`disabled-${mic.deviceId}`}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-border bg-bg-primary/40 opacity-60"
              >
                <div className="flex items-center gap-2 min-w-0">
                  <span className="text-sm text-text-muted truncate">{mic.label}</span>
                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-bg-tertiary border border-border text-text-muted shrink-0">
                    {t({ en: 'Disabled', fr: 'Désactivé' })}
                  </span>
                </div>
                <Button variant="secondary" size="sm" onClick={() => addDeviceToPriority(mic)}>
                  {t({ en: 'Re-enable', fr: 'Réactiver' })}
                </Button>
              </div>
            ))}
            {unlistedMics.map((mic) => (
              <div
                key={mic.deviceId}
                className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-dashed border-border bg-bg-primary/60"
              >
                <span className="text-sm text-text-secondary truncate">{mic.label}</span>
                <Button variant="secondary" size="sm" onClick={() => addDeviceToPriority(mic)}>
                  {t({ en: 'Add to priority', fr: 'Ajouter' })}
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* System-wide dictation (OpenFox Desktop only) */}
      <div className="space-y-3 border-t border-border pt-5">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h4 className="text-sm font-medium text-text-primary">
              {t({
                en: 'System-wide dictation (OpenFox Desktop)',
                fr: 'Dictée globale sur tout le PC/Mac (OpenFox Desktop)',
              })}
            </h4>
            <p className="text-xs text-text-muted">
              {speechBridge
                ? t({
                    en: 'Press a global shortcut anywhere to dictate with a floating overlay. Pressing again copies the text and pastes it into the focused input.',
                    fr: 'Appuyez sur un raccourci n’importe où pour dicter via l’overlay flottant. Réappuyez pour copier et coller dans le champ actif.',
                  })
                : t({
                    en: 'Available when running inside OpenFox Desktop.',
                    fr: 'Disponible lorsque vous utilisez OpenFox Desktop.',
                  })}
            </p>
          </div>
          {speechBridge && (
            <Toggle
              enabled={globalEnabledSetting.value === 'true'}
              onClick={() => {
                const next = globalEnabledSetting.value !== 'true'
                void setSetting(SETTINGS_KEYS.SPEECH_GLOBAL_ENABLED, next ? 'true' : 'false')
                void speechBridge
                  .syncSettings({ enabled: next, shortcuts })
                  .then((res) => setShortcutErrors(res.failed))
              }}
            />
          )}
        </div>

        {speechBridge && (
          <div className="space-y-2.5">
            <div className="space-y-1.5">
              {shortcuts.map((shortcut) => (
                <div
                  key={shortcut}
                  className="flex items-center justify-between gap-2 px-3 py-2 rounded-lg border border-border bg-bg-primary"
                >
                  <span className="text-sm font-mono text-text-primary">{shortcut}</span>
                  <button
                    type="button"
                    onClick={() => removeShortcut(shortcut)}
                    className="px-1.5 py-0.5 text-xs rounded hover:bg-bg-tertiary text-text-muted hover:text-accent-error"
                    aria-label={t({ en: 'Remove shortcut', fr: 'Supprimer le raccourci' })}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>

            {shortcutErrors.map((err) => (
              <p key={err.shortcut} className="text-xs text-accent-error">
                {`${err.shortcut}: ${err.error}`}
              </p>
            ))}

            <div className="flex flex-wrap items-center gap-2">
              <Button variant="secondary" size="sm" onClick={() => setRecordingShortcut((v) => !v)}>
                {recordingShortcut
                  ? t({ en: 'Press shortcut keys…', fr: 'Appuyez sur les touches…' })
                  : t({ en: 'Record shortcut', fr: 'Enregistrer un raccourci' })}
              </Button>
              <input
                type="text"
                value={manualShortcut}
                onChange={(e) => setManualShortcut(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault()
                    addShortcut(manualShortcut)
                  }
                }}
                placeholder={t({ en: 'Alt+Space', fr: 'Alt+Space' })}
                className="flex-1 min-w-[160px] px-3 py-1.5 text-sm font-mono bg-bg-primary border border-border rounded-lg text-text-primary placeholder-text-muted focus:outline-none focus:ring-2 focus:ring-accent-primary"
              />
              <Button
                variant="secondary"
                size="sm"
                onClick={() => addShortcut(manualShortcut)}
                disabled={!manualShortcut.trim()}
              >
                {t({ en: 'Add', fr: 'Ajouter' })}
              </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
