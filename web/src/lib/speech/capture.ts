/**
 * Microphone capture at 16 kHz mono, following the tinyasr web demo: the
 * device's own rate is resampled in an AudioWorklet and delivered as 40 ms
 * (640-sample) chunks — the size the recognizer's streaming API expects.
 */

const PROCESSOR_NAME = 'openfox-resample'
const CHUNK_SAMPLES = 640

const WORKLET_SOURCE = `
class OpenfoxResample extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ratio = sampleRate / 16000;
    this.t = 0;
    this.prev = 0;
    this.prevOut = 0;
    this.out = [];
  }
  process(inputs) {
    const ch = inputs[0][0];
    if (!ch) return true;
    const r = this.ratio;
    const n = ch.length;
    const x = new Float32Array(n);
    for (let j = 0; j < n; j++) {
      const a = j > 0 ? ch[j - 1] : this.prev;
      const b = ch[j];
      const c = j + 1 < n ? ch[j + 1] : ch[j];
      x[j] = r >= 2 ? (a + b + c) / 3 : b;
    }
    let t = this.t;
    while (t < n - 1) {
      const k = Math.floor(t);
      const f = t - k;
      const a = k < 0 ? this.prevOut : x[k];
      this.out.push(a + (x[k + 1] - a) * f);
      t += r;
    }
    this.t = t - n;
    this.prev = ch[n - 1];
    this.prevOut = x[n - 1];
    if (this.out.length >= ${CHUNK_SAMPLES}) {
      const chunk = Float32Array.from(this.out);
      this.out = [];
      this.port.postMessage(chunk, [chunk.buffer]);
    }
    return true;
  }
}
registerProcessor('${PROCESSOR_NAME}', OpenfoxResample);
`

export interface MicStream {
  stream: MediaStream
  ctx: AudioContext
}

/** Open the microphone; `raw` disables the browser's echo/noise/gain processing. */
export async function openMic(
  raw: boolean,
  onChunk: (pcm: Float32Array) => void,
  deviceId?: string,
): Promise<MicStream> {
  const baseConstraints: MediaTrackConstraints | boolean = raw
    ? { echoCancellation: false, noiseSuppression: false, autoGainControl: false }
    : true
  const audio: MediaTrackConstraints | boolean = deviceId
    ? {
        ...(typeof baseConstraints === 'object' ? baseConstraints : {}),
        deviceId: { ideal: deviceId },
      }
    : baseConstraints

  let stream: MediaStream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio })
  } catch (err) {
    if (!deviceId) throw err
    // Fallback to the OS default microphone if the preferred device disappeared.
    stream = await navigator.mediaDevices.getUserMedia({ audio: baseConstraints })
  }
  try {
    const ctx = new AudioContext()
    const url = URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: 'text/javascript' }))
    await ctx.audioWorklet.addModule(url)
    URL.revokeObjectURL(url)
    const source = ctx.createMediaStreamSource(stream)
    const node = new AudioWorkletNode(ctx, PROCESSOR_NAME)
    node.port.onmessage = (e) => onChunk(e.data as Float32Array)
    source.connect(node)
    if (ctx.state === 'suspended') await ctx.resume()
    return { stream, ctx }
  } catch (err) {
    stream.getTracks().forEach((t) => t.stop())
    throw err
  }
}

export function closeMic(mic: MicStream): void {
  mic.stream.getTracks().forEach((t) => t.stop())
  void mic.ctx.close()
}
