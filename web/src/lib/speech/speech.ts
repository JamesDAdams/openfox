/** Pure helpers for speech-to-text: capability check and transcript insertion. */

/** Whether the browser has the APIs speech capture needs. */
export function isSpeechSupported(): boolean {
  return (
    typeof navigator !== 'undefined' &&
    typeof navigator.mediaDevices?.getUserMedia === 'function' &&
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' &&
    typeof DecompressionStream !== 'undefined'
  )
}

/** Insert `transcript` at `pos`, padding with spaces where words would stick together. */
export function insertTranscript(text: string, transcript: string, pos: number): { text: string; cursor: number } {
  const at = Math.max(0, Math.min(pos, text.length))
  const before = text.slice(0, at)
  const after = text.slice(at)
  const insert = (before && !/\s$/.test(before) ? ' ' : '') + transcript + (after && !/^\s/.test(after) ? ' ' : '')
  return { text: before + insert + after, cursor: at + insert.length }
}
