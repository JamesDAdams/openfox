import { MODEL_BY_LANG } from './models'

export type SpeechLoadMode = 'onClick' | 'onStartup'

export interface SpeechDevicePreference {
  deviceId: string
  label: string
}

export interface SpeechLanguageOption {
  code: string
  label: string
  model: string
}

const LANGUAGE_LABELS: Record<string, string> = {
  en: 'English',
  fr: 'Français',
  de: 'Deutsch',
  es: 'Español',
  it: 'Italiano',
  pt: 'Português',
  nl: 'Nederlands',
  sv: 'Svenska',
  no: 'Norsk',
  nn: 'Norsk Nynorsk',
  da: 'Dansk',
  is: 'Íslenska',
  af: 'Afrikaans',
  ru: 'Русский',
  uk: 'Українська',
  pl: 'Polski',
  cs: 'Čeština',
  sk: 'Slovenčina',
  bg: 'Български',
  sr: 'Српски',
  hr: 'Hrvatski',
  bs: 'Bosanski',
  sl: 'Slovenščina',
  mk: 'Македонски',
  ro: 'Română',
  sq: 'Shqip',
  hu: 'Magyar',
  fi: 'Suomi',
  et: 'Eesti',
  el: 'Ελληνικά',
  tr: 'Türkçe',
  az: 'Azərbaycan',
  ar: 'العربية',
  he: 'עברית',
  fa: 'فارسی',
  hi: 'हिन्दी',
  mr: 'मराठी',
  ur: 'اردو',
  bn: 'বাংলা',
  gu: 'ગુજરાતી',
  pa: 'ਪੰਜਾਬੀ',
  ta: 'தமிழ்',
  te: 'తెలుగు',
  kn: 'ಕನ್ನಡ',
  ml: 'മലയാളം',
  si: 'සිංහල',
  or: 'ଓଡ଼ିଆ',
  as: 'অসমীয়া',
  zh: '中文',
  ja: '日本語',
  ko: '한국어',
  vi: 'Tiếng Việt',
  id: 'Bahasa Indonesia',
  ms: 'Bahasa Melayu',
  km: 'ខ្មែរ',
  kk: 'Қазақ',
  ky: 'Кыргызча',
  uz: 'Oʻzbek',
  tg: 'Тоҷикӣ',
  tk: 'Türkmençe',
  mn: 'Монгол',
  ka: 'ქართული',
  hy: 'Հայերեն',
  lt: 'Lietuvių',
  lv: 'Latviešu',
  ku: 'Kurdî',
  kmr: 'Kurmancî',
  ckb: 'سۆرانی',
  tt: 'Татар',
  ba: 'Башҡорт',
  am: 'አማርኛ',
  be: 'Беларуская',
}

export const DEFAULT_GLOBAL_SHORTCUT = 'CommandOrControl+Shift+Space'
export const LAST_LANG_STORAGE_KEY = 'openfox.speech.lang'

export function getAvailableSpeechLanguages(): SpeechLanguageOption[] {
  return Object.entries(MODEL_BY_LANG)
    .map(([code, model]) => ({
      code,
      label: LANGUAGE_LABELS[code] ?? code.toUpperCase(),
      model,
    }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

export function resolveSpeechModelInfo(
  languageSetting: string | null | undefined,
  lastDetectedLang = 'en',
): { mode: 'auto' | 'forced'; language: string; model: string } {
  const normalized = (languageSetting ?? 'auto').trim()
  if (normalized && normalized !== 'auto' && MODEL_BY_LANG[normalized]) {
    return { mode: 'forced', language: normalized, model: MODEL_BY_LANG[normalized]! }
  }
  const effectiveLang = MODEL_BY_LANG[lastDetectedLang] ? lastDetectedLang : 'en'
  return { mode: 'auto', language: effectiveLang, model: MODEL_BY_LANG[effectiveLang] ?? 'en-ru-uk' }
}

export function parseDevicePriorityList(raw: string | null | undefined): SpeechDevicePreference[] {
  if (!raw) return []
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return []
    const seen = new Set<string>()
    const result: SpeechDevicePreference[] = []
    for (const item of parsed) {
      if (!item || typeof item !== 'object') continue
      const candidate = item as { deviceId?: unknown; label?: unknown }
      if (typeof candidate.deviceId !== 'string' || !candidate.deviceId.trim()) continue
      if (seen.has(candidate.deviceId)) continue
      seen.add(candidate.deviceId)
      result.push({
        deviceId: candidate.deviceId,
        label: typeof candidate.label === 'string' && candidate.label.trim() ? candidate.label : candidate.deviceId,
      })
    }
    return result
  } catch {
    return []
  }
}

export function parseShortcutsList(raw: string | null | undefined): string[] {
  if (!raw) return [DEFAULT_GLOBAL_SHORTCUT]
  try {
    const parsed = JSON.parse(raw) as unknown
    if (!Array.isArray(parsed)) return [DEFAULT_GLOBAL_SHORTCUT]
    const seen = new Set<string>()
    const result: string[] = []
    for (const item of parsed) {
      if (typeof item !== 'string') continue
      const trimmed = item.trim()
      if (!trimmed || seen.has(trimmed)) continue
      seen.add(trimmed)
      result.push(trimmed)
    }
    return result
  } catch {
    return [DEFAULT_GLOBAL_SHORTCUT]
  }
}

/**
 * Pick the highest-priority microphone that is currently connected.
 * Matches by `deviceId` first, then falls back to exact normalized `label`
 * (browsers can rotate deviceIds across origins or USB reconnects).
 */
export function pickPreferredMicDeviceId(
  priority: SpeechDevicePreference[],
  available: Array<{ deviceId: string; label: string; kind: string }>,
): string | undefined {
  const inputs = available.filter((d) => d.kind === 'audioinput')
  if (inputs.length === 0 || priority.length === 0) return undefined
  for (const pref of priority) {
    const byId = inputs.find((d) => d.deviceId === pref.deviceId)
    if (byId) return byId.deviceId
    const prefLabel = pref.label.trim().toLowerCase()
    if (prefLabel && prefLabel !== pref.deviceId.toLowerCase()) {
      const byLabel = inputs.find((d) => d.label.trim().toLowerCase() === prefLabel)
      if (byLabel) return byLabel.deviceId
    }
  }
  return undefined
}

export function isPreferredMicConnected(
  pref: SpeechDevicePreference,
  available: Array<{ deviceId: string; label: string; kind: string }>,
): boolean {
  return pickPreferredMicDeviceId([pref], available) !== undefined
}

/** Convert a keyboard event into an Electron accelerator string, or null if unsupported/modifier-only. */
export function keyboardEventToAccelerator(event: {
  key: string
  code?: string
  metaKey: boolean
  ctrlKey: boolean
  altKey: boolean
  shiftKey: boolean
}): string | null {
  const key = event.key
  if (['Meta', 'Control', 'Alt', 'Shift'].includes(key)) return null
  const modifiers: string[] = []
  if (event.metaKey || event.ctrlKey) modifiers.push('CommandOrControl')
  if (event.altKey) modifiers.push('Alt')
  if (event.shiftKey) modifiers.push('Shift')

  const keyMap: Record<string, string> = {
    ' ': 'Space',
    ArrowUp: 'Up',
    ArrowDown: 'Down',
    ArrowLeft: 'Left',
    ArrowRight: 'Right',
    Escape: 'Esc',
    Enter: 'Return',
  }
  let normalizedKey = keyMap[key] ?? (key.length === 1 && /^[\x21-\x7e]$/.test(key) ? key.toUpperCase() : '')

  // Fall back to physical key `code` on non-US layouts (e.g. AZERTY é/è/à/§).
  if (!normalizedKey && event.code) {
    if (/^Key[A-Z]$/.test(event.code)) normalizedKey = event.code.slice(3)
    else if (/^Digit[0-9]$/.test(event.code)) normalizedKey = event.code.slice(5)
    else if (/^F([1-9]|1[0-9]|2[0-4])$/.test(event.code)) normalizedKey = event.code
  }

  // Electron globalShortcut rejects non-ASCII keys (like `§`) with a native conversion error.
  if (!normalizedKey && /^F([1-9]|1[0-9]|2[0-4])$/.test(key)) {
    normalizedKey = key
  }
  if (!normalizedKey) return null
  return modifiers.length > 0 ? `${modifiers.join('+')}+${normalizedKey}` : normalizedKey
}
