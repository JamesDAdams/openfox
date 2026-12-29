// @vitest-environment happy-dom
import { act, renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'

const { tinyasr, capture, onTranscript, onError, guessQueue } = vi.hoisted(() => ({
  tinyasr: {
    loadModel: vi.fn(async () => {}),
    startSession: vi.fn(async () => {}),
    pushAudio: vi.fn(async () => ''),
    replayAudio: vi.fn(async () => ''),
    stopSession: vi.fn(async () => 'bonjour le monde'),
    detectLanguage: vi.fn(),
  },
  capture: { openMic: vi.fn(), closeMic: vi.fn() },
  onTranscript: vi.fn(),
  onError: vi.fn(),
  guessQueue: [] as ({ lang: string; p: number; top: { lang: string; p: number }[] } | null)[],
}))

vi.mock('../lib/speech/tinyasr', () => tinyasr)
vi.mock('../lib/speech/capture', () => capture)
vi.mock('../lib/speech/speech', () => ({ isSpeechSupported: () => true }))

tinyasr.detectLanguage.mockImplementation(async () => guessQueue.shift() ?? null)

let chunkSink: ((pcm: Float32Array) => void) | null = null

capture.openMic.mockImplementation(async (_raw: boolean, onChunk: (pcm: Float32Array) => void) => {
  chunkSink = onChunk
  return { stream: {}, ctx: {} }
})

import { useSpeechToText } from './useSpeechToText'

const guess = (lang: string, p: number) => ({ lang, p, top: [{ lang, p }] })

async function flush() {
  for (let i = 0; i < 20; i++) await Promise.resolve()
}

afterEach(() => {
  vi.clearAllMocks()
  guessQueue.length = 0
  chunkSink = null
  localStorage.clear()
  tinyasr.stopSession.mockResolvedValue('bonjour le monde')
})

describe('useSpeechToText', () => {
  it('records, streams the audio and hands back the transcript', async () => {
    const { result } = renderHook(() => useSpeechToText({ onTranscript, onError }))
    await act(async () => {
      result.current.toggle()
      await flush()
    })
    expect(result.current.state).toBe('recording')

    await act(async () => {
      chunkSink!(new Float32Array(16000))
      await flush()
    })
    expect(tinyasr.pushAudio).toHaveBeenCalledTimes(1)

    await act(async () => {
      result.current.toggle()
      await flush()
    })
    expect(onTranscript).toHaveBeenCalledWith('bonjour le monde')
    expect(result.current.state).toBe('idle')
  })

  it('switches the language and replays the audio when tinylid hears another one', async () => {
    localStorage.setItem('openfox.speech.lang', 'en')
    guessQueue.push(guess('fr', 0.95))
    const { result } = renderHook(() => useSpeechToText({ onTranscript, onError }))
    await act(async () => {
      result.current.toggle()
      await flush()
    })
    await act(async () => {
      chunkSink!(new Float32Array(16000))
      await flush()
    })
    expect(tinyasr.loadModel).toHaveBeenCalledWith('fr-de')
    expect(tinyasr.replayAudio).toHaveBeenCalledWith('fr-de', 'fr', expect.any(Array))
    expect(localStorage.getItem('openfox.speech.lang')).toBe('fr')
  })

  it('releases the microphone when unmounted while recording', async () => {
    const { result, unmount } = renderHook(() => useSpeechToText({ onTranscript, onError }))
    await act(async () => {
      result.current.toggle()
      await flush()
    })
    expect(result.current.state).toBe('recording')
    unmount()
    expect(capture.closeMic).toHaveBeenCalled()
    expect(onTranscript).not.toHaveBeenCalled()
  })
})
