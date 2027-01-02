import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '@shared/i18n/index.js'
import { isSpeechSupported } from '../lib/speech/speech'
import { closeMic, openMic, type MicStream } from '../lib/speech/capture'
import { MODEL_BY_LANG, langForModel } from '../lib/speech/models'
import {
  detectLanguage,
  loadModel,
  pushAudio,
  replayAudio,
  startSession,
  stopSession,
  type LanguageGuess,
} from '../lib/speech/tinyasr'

export type SpeechToTextState = 'idle' | 'recording' | 'downloading' | 'transcribing'

// Spoken-language checks while recording, same thresholds as the upstream demo:
// after this much speech (pauses not counted), that confident, tinylid's answer counts.
const LID_STEPS: [number, number][] = [
  [1, 0.85],
  [2, 0.75],
  [5, 0.6],
]
// At stop, an unsure answer only replaces the current language above this probability.
const LID_MOVE = 0.4
const DEFAULT_LANG = 'en'
const MIN_SPEECH_FOR_FINAL_LID = 0.5
import {
  LAST_LANG_STORAGE_KEY,
  parseDevicePriorityList,
  pickPreferredMicDeviceId,
  resolveSpeechModelInfo,
} from '../lib/speech/config'
import { settingResource, SETTINGS_KEYS } from '../lib/resources'
import { snapshot } from '../lib/resourceCache'

function readCachedSetting(key: string): string | undefined {
  return snapshot<string>(settingResource.keyOf(key)).data
}

/** The last language tinylid was sure of: where the next recording starts. */
function readSavedLang(): string {
  try {
    const saved = localStorage.getItem(LAST_LANG_STORAGE_KEY)
    if (saved && MODEL_BY_LANG[saved]) return saved
  } catch {
    // storage unavailable
  }
  return DEFAULT_LANG
}

function saveLang(lang: string): void {
  try {
    localStorage.setItem(LAST_LANG_STORAGE_KEY, lang)
  } catch {
    // storage unavailable
  }
}

export async function preloadSpeechModel(languageSetting?: string): Promise<void> {
  const setting = languageSetting ?? readCachedSetting(SETTINGS_KEYS.SPEECH_LANGUAGE) ?? 'auto'
  const info = resolveSpeechModelInfo(setting, readSavedLang())
  await loadModel(info.model)
}

interface Options {
  onTranscript: (text: string) => void
  onError: (message: string | null) => void
  /** Live text while speaking: replaces the previous partial (may be empty). */
  onPartial?: (text: string) => void
}

interface Rec {
  lang: string
  file: string
  forced: boolean
  /** live language checks consumed */
  step: number
  /** a live check already confirmed `lang` */
  confirmed: boolean
  done: boolean
}

function concat(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((n, c) => n + c.length, 0)
  const out = new Float32Array(total)
  let at = 0
  for (const c of chunks) {
    out.set(c, at)
    at += c.length
  }
  return out
}

/** Language to use for the final pass, or null to keep the current one. */
function pickFinalLanguage(guess: LanguageGuess | null, current: string): string | null {
  if (!guess) return null
  if (guess.p >= 0.6 && guess.lang !== 'other' && MODEL_BY_LANG[guess.lang]) return guess.lang
  const like = guess.top.find((x) => MODEL_BY_LANG[x.lang] && x.p >= 0.1)
  if (like && like.p >= LID_MOVE && like.lang !== current) return like.lang
  return null
}

export function useSpeechToText({ onTranscript, onError, onPartial }: Options) {
  const [state, setState] = useState<SpeechToTextState>('idle')
  // The recording lives in refs and resolves seconds after render: always read
  // the latest callbacks through this ref.
  const callbacksRef = useRef({ onTranscript, onError, onPartial })
  callbacksRef.current = { onTranscript, onError, onPartial }
  // Bumped to invalidate whatever a previous recording still has in flight.
  const runRef = useRef(0)
  const micRef = useRef<MicStream | null>(null)
  const recRef = useRef<Rec | null>(null)
  const audioRef = useRef<Float32Array[]>([])
  // Chunks pushed to the worker and live language checks, serialized.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve())
  // The remembered language: where the next recording starts.
  const lastLangRef = useRef(readSavedLang())

  const fail = useCallback((err: unknown) => {
    callbacksRef.current.onError(
      t(
        { en: 'Transcription failed: {{message}}', fr: 'Échec de la transcription : {{message}}' },
        { message: (err as Error)?.message ?? String(err) },
      ),
    )
  }, [])

  const teardown = useCallback(() => {
    if (micRef.current) {
      closeMic(micRef.current)
      micRef.current = null
    }
  }, [])

  const switchTo = useCallback(async (run: number, rec: Rec, lang: string, force = false) => {
    const model = MODEL_BY_LANG[lang]
    if (!model) return
    await loadModel(model)
    if (runRef.current !== run || (rec.done && !force)) return
    rec.lang = lang
    rec.file = model
    const text = await replayAudio(model, langForModel(model, lang), audioRef.current)
    if (runRef.current !== run) return
    callbacksRef.current.onPartial?.(text)
  }, [])

  // The live language check in flight; `finish` waits for it so a switch
  // started by the last chunk still lands before the final pass.
  const maybeDetect = useCallback(
    async (run: number) => {
      const rec = recRef.current
      if (!rec || rec.done || rec.forced || rec.step >= LID_STEPS.length) return
      const [sec, minP] = LID_STEPS[rec.step]!
      const total = audioRef.current.reduce((n, c) => n + c.length, 0)
      if (total < sec * 16000) return
      const guess = await detectLanguage(concat(audioRef.current), sec)
      if (runRef.current !== run || rec.done) return
      // null: not enough speech yet — ask again on the next chunk, same step.
      if (!guess) return
      rec.step++
      if (guess.p < minP || guess.lang === 'other') return
      if (!MODEL_BY_LANG[guess.lang]) return
      if (guess.lang === rec.lang) {
        rec.confirmed = true
        lastLangRef.current = guess.lang
        saveLang(guess.lang)
        return
      }
      if (rec.confirmed && guess.p < 0.8) return
      lastLangRef.current = guess.lang
      saveLang(guess.lang)
      await switchTo(run, rec, guess.lang)
      rec.confirmed = true
    },
    [switchTo],
  )

  const begin = useCallback(async () => {
    if (!isSpeechSupported()) {
      callbacksRef.current.onError(
        t({ en: 'Microphone is not available in this browser.', fr: 'Microphone indisponible dans ce navigateur.' }),
      )
      return
    }
    callbacksRef.current.onError(null)
    audioRef.current = []
    const run = ++runRef.current
    const languageSetting = readCachedSetting(SETTINGS_KEYS.SPEECH_LANGUAGE) ?? 'auto'
    const resolved = resolveSpeechModelInfo(languageSetting, lastLangRef.current)
    const lang = resolved.language
    const model = resolved.model
    const forced = resolved.mode === 'forced'
    setState('downloading')

    // Audio goes to the worker in order, one chunk at a time; the live language
    // checks ride the same queue so they never overlap a replay.
    queueRef.current = Promise.resolve()
    const onChunk = (chunk: Float32Array) => {
      if (runRef.current !== run) return
      audioRef.current.push(chunk)
      queueRef.current = queueRef.current
        .then(async () => {
          if (runRef.current !== run || recRef.current?.done) return
          const text = await pushAudio(chunk)
          if (runRef.current !== run) return
          callbacksRef.current.onPartial?.(text)
          await maybeDetect(run)
        })
        .catch((err: unknown) => {
          if (runRef.current === run) fail(err)
        })
    }

    try {
      await loadModel(model)
      if (runRef.current !== run) return
      let preferredDeviceId: string | undefined
      const priority = parseDevicePriorityList(readCachedSetting(SETTINGS_KEYS.SPEECH_INPUT_DEVICES))
      if (priority.length > 0 && navigator.mediaDevices?.enumerateDevices) {
        try {
          const devices = await navigator.mediaDevices.enumerateDevices()
          preferredDeviceId = pickPreferredMicDeviceId(priority, devices)
        } catch {
          // fall back to OS default mic
        }
      }
      const mic = await openMic(true, onChunk, preferredDeviceId)
      if (runRef.current !== run) {
        closeMic(mic)
        return
      }
      micRef.current = mic
      await startSession(model, langForModel(model, lang))
      if (runRef.current !== run) return
      recRef.current = { lang, file: model, forced, step: 0, confirmed: forced, done: false }
      setState('recording')
    } catch (err) {
      teardown()
      recRef.current = null
      setState('idle')
      fail(err)
    }
  }, [fail, maybeDetect, teardown])

  const finish = useCallback(async () => {
    const rec = recRef.current
    if (!rec) return
    const run = runRef.current
    teardown()
    setState('transcribing')
    try {
      // Drain the pipeline first: a language switch started by the last chunks
      // must land before the final pass.
      await queueRef.current.catch(() => {})
      if (runRef.current !== run) return
      rec.done = true
      // One last look at the whole clip when no live check confirmed the language.
      // detectLanguage returns null when the clip holds less than the minimum speech.
      if (!rec.confirmed) {
        const guess = await detectLanguage(concat(audioRef.current), MIN_SPEECH_FOR_FINAL_LID)
        if (runRef.current !== run) return
        const pick = pickFinalLanguage(guess, rec.lang)
        if (pick && pick !== rec.lang) await switchTo(run, rec, pick, true)
        if (runRef.current !== run) return
      }
      const text = (await stopSession()).trim()
      if (runRef.current !== run) return
      if (text) {
        lastLangRef.current = rec.lang
        saveLang(rec.lang)
        callbacksRef.current.onTranscript(text)
      } else {
        callbacksRef.current.onError(t({ en: 'No speech detected.', fr: 'Aucune parole détectée.' }))
      }
    } catch (err) {
      if (runRef.current === run) fail(err)
    } finally {
      if (runRef.current === run) {
        recRef.current = null
        setState('idle')
      }
    }
  }, [fail, switchTo, teardown])

  const cancel = useCallback(() => {
    const rec = recRef.current
    if (rec && !rec.done) void stopSession().catch(() => {})
    runRef.current++
    teardown()
    recRef.current = null
    callbacksRef.current.onPartial?.('')
    setState('idle')
  }, [teardown])

  // Leaving the composer while recording releases the microphone.
  useEffect(() => cancel, [cancel])

  const toggle = useCallback(() => {
    if (state === 'idle') void begin()
    else if (state === 'recording') void finish()
    else cancel()
  }, [state, begin, finish, cancel])

  return { state, toggle, supported: isSpeechSupported() }
}
