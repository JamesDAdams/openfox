/**
 * In-browser speech recognition via tinyasr (https://github.com/dkaraush/tinyasr),
 * following the upstream web demo: a streaming session per recording, plus
 * tinylid for spoken-language identification.
 * All inference runs locally in a Web Worker; the wasm binary, the VAD model,
 * tinylid and the language models are downloaded once from a pinned commit and
 * cached. Single-threaded on purpose: threaded wasm needs SharedArrayBuffer,
 * which requires COOP/COEP headers the OpenFox server does not send.
 */

const REPO = 'https://raw.githubusercontent.com/dkaraush/tinyasr/c2e03f26442ab2e4b9e14c3919a85eede2f86d84'
const CACHE = 'tinyasr-v1'

const workerSource = `
let x = null, MEM = null, vad = null, lid = null, nlang = 0;
const models = {};
const mem = () => new Uint8Array(MEM.buffer);
const str = (p) => { if (!p) return null; const m = mem(); let e = p; while (m[e]) e++; return new TextDecoder().decode(m.slice(p, e)); };
const put = (b) => { const p = x.tinyasr_alloc(b.length); mem().set(b, p); return [p, b.length]; };
const cstr = (s) => put(new TextEncoder().encode(s + "\\0"));
const withPcm = (a, f) => { const p = x.tinyasr_alloc(a.length * 4); new Float32Array(MEM.buffer, p, a.length).set(a); try { return f(p); } finally { x.tinyasr_dealloc(p, a.length * 4); } };

function load(file, buf) {
  if (models[file]) return;
  const a = put(new Uint8Array(buf)), v = put(vad), err = x.tinyasr_alloc(256);
  const m = x.tinyasr_load(a[0], a[1], v[0], v[1], err, 256);
  x.tinyasr_dealloc(a[0], a[1]); x.tinyasr_dealloc(v[0], v[1]);
  const e = str(err); x.tinyasr_dealloc(err, 256);
  if (!m) throw new Error(e || "could not load " + file);
  models[file] = m;
}

let S = 0, M = 0, committed = [], open = [], tail = [];
function start(file, lang) {
  if (S) { x.tinyasr_session_free(S); S = 0; }
  M = models[file];
  if (!M) throw new Error("model not loaded: " + file);
  const l = cstr(lang), err = x.tinyasr_alloc(512);
  mem()[err] = 0;
  const s = x.tinyasr_session_new(M, l[0], x.tinyasr_clock(), 1, 0, err, 512);
  const e = str(err);
  x.tinyasr_dealloc(l[0], l[1]); x.tinyasr_dealloc(err, 512);
  if (!s) throw new Error(e || "could not start recognition");
  S = s; committed = []; open = []; tail = [];
}
function apply(events) {
  for (const e of events) {
    if (e.type === "commit") { committed.push(...e.words.map((w) => w.text)); open = []; tail = []; }
    else if (e.type === "replace") { committed = e.words.map((w) => w.text); open = []; tail = []; }
    else if (e.type === "partial") {
      open = (e.open || []).map((w) => w.text);
      tail = (e.tail || []).map((w) => w.text);
    }
  }
  return [...committed, ...open, ...tail].join(" ");
}
// Live text: committed words plus the words still in progress.
function push(chunk) {
  if (!S) return "";
  return apply(JSON.parse(str(withPcm(chunk, (p) => x.tinyasr_session_push(S, p, chunk.length)))));
}
function finish() {
  if (!S) return committed.join(" ");
  apply(JSON.parse(str(x.tinyasr_session_finish(S))));
  const text = committed.join(" ");
  x.tinyasr_session_free(S); S = 0;
  return text;
}
function detect(pcm, minSec) {
  if (!lid) return null;
  const out = x.tinylid_alloc(pcm.length * 4);
  // Silero VAD keeps only the speech (pauses, noise and silence left out).
  const n = Number(withPcm(pcm, (p) => x.tinylid_speech(lid, p, pcm.length, out)));
  // Not enough speech yet: null means "ask again later", not "no language".
  if (n < minSec * 16000) { x.tinylid_dealloc(out, pcm.length * 4); return null; }
  const probs = x.tinylid_alloc(nlang * 4);
  const rc = x.tinylid_predict(lid, out, Math.min(n, 30 * 16000), 16000, 0, probs);
  const pr = new Float32Array(MEM.buffer, probs, nlang).slice();
  x.tinylid_dealloc(out, pcm.length * 4); x.tinylid_dealloc(probs, nlang * 4);
  if (rc !== 0) return null;
  const top = Array.from(pr)
    .map((p, i) => ({ lang: str(x.tinylid_language(lid, i)), p }))
    .sort((a, b) => b.p - a.p)
    .slice(0, 5);
  return { lang: top[0].lang, p: top[0].p, top };
}

onmessage = (ev) => {
  const m = ev.data;
  try {
    let value = null;
    if (m.type === "init") {
      vad = new Uint8Array(m.vad);
      const ex = new WebAssembly.Instance(new WebAssembly.Module(m.wasm), {
        env: { now: () => performance.now() / 1000 },
      });
      x = ex.exports;
      MEM = x.memory;
      const b = new Uint8Array(m.lid);
      const p = x.tinylid_alloc(b.length); mem().set(b, p);
      lid = x.tinylid_load(p, b.length);
      x.tinylid_dealloc(p, b.length);
      nlang = x.tinylid_num_languages(lid);
      const v = put(vad);
      x.tinylid_set_vad(lid, v[0], v[1]);
      x.tinyasr_dealloc(v[0], v[1]);
    } else if (m.type === "model") {
      load(m.file, m.buf);
    } else if (m.type === "start") {
      start(m.file, m.lang);
    } else if (m.type === "audio") {
      value = push(m.x);
    } else if (m.type === "replay") {
      start(m.file, m.lang);
      for (const c of m.chunks) value = push(c);
    } else if (m.type === "stop") {
      value = finish();
    } else if (m.type === "lid") {
      value = detect(m.x, m.sec);
    }
    postMessage({ id: m.id, ok: true, value });
  } catch (e) {
    postMessage({ id: m.id, ok: false, error: String((e && e.message) || e) });
  }
};
`

async function cached(url: string): Promise<ArrayBuffer> {
  const store = typeof caches === 'undefined' ? null : await caches.open(CACHE)
  let res = store ? await store.match(url) : undefined
  if (!res) {
    res = await fetch(url)
    if (!res.ok) throw new Error(`tinyasr download failed: ${res.status} ${res.statusText}`)
    if (store) await store.put(url, res.clone())
  }
  return res.arrayBuffer()
}

async function gunzip(buf: ArrayBuffer): Promise<ArrayBuffer> {
  const head = new Uint8Array(buf, 0, Math.min(2, buf.byteLength))
  if (head[0] !== 0x1f || head[1] !== 0x8b) return buf
  return new Response(new Blob([buf]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
}

interface Engine {
  request: (msg: Record<string, unknown>, transfer?: Transferable[]) => Promise<unknown>
}

let enginePromise: Promise<Engine> | null = null
const loadedModels = new Set<string>()

async function spawn(): Promise<Engine> {
  const url = URL.createObjectURL(new Blob([workerSource], { type: 'text/javascript' }))
  const worker = new Worker(url)
  URL.revokeObjectURL(url)
  let nextId = 1
  const pending = new Map<number, { resolve: (v: unknown) => void; reject: (e: Error) => void }>()
  worker.onmessage = (e) => {
    const { id, ok, value, error } = e.data
    const entry = pending.get(id)
    if (!entry) return
    pending.delete(id)
    if (ok) entry.resolve(value)
    else entry.reject(new Error(error))
  }
  worker.onerror = (e) => {
    for (const entry of pending.values()) entry.reject(new Error(e.message || 'speech worker failed'))
    pending.clear()
  }
  const request = (msg: Record<string, unknown>, transfer: Transferable[] = []) =>
    new Promise<unknown>((resolve, reject) => {
      const id = nextId++
      pending.set(id, { resolve, reject })
      worker.postMessage({ ...msg, id }, transfer)
    })
  const [wasm, vad, lid] = await Promise.all([
    cached(`${REPO}/web/tinyasr.wasm`),
    cached(`${REPO}/models/silero_vad.onnx.gz`).then(gunzip),
    cached(`${REPO}/models/tinylid.bin.gz`).then(gunzip),
  ])
  await request({ type: 'init', wasm, vad, lid }, [wasm, vad, lid])
  return { request }
}

function engine(): Promise<Engine> {
  enginePromise ??= spawn().catch((err) => {
    enginePromise = null
    throw err
  })
  return enginePromise
}

export async function loadModel(file: string): Promise<void> {
  if (loadedModels.has(file)) return
  const e = await engine()
  await e.request({
    type: 'model',
    file,
    buf: await gunzip(await cached(`${REPO}/models/${file}.tzf.gz`)),
  })
  loadedModels.add(file)
}

/** Start a streaming recognition session for one recording. */
export async function startSession(file: string, lang: string): Promise<void> {
  await loadModel(file)
  const e = await engine()
  await e.request({ type: 'start', file, lang })
}

/** Push 16 kHz mono PCM; resolves with the text committed so far. */
export async function pushAudio(pcm16k: Float32Array): Promise<string> {
  const e = await engine()
  return (await e.request({ type: 'audio', x: pcm16k })) as string
}

/** Replay a whole recording into a new session (used when the language switches). */
export async function replayAudio(file: string, lang: string, chunks: Float32Array[]): Promise<string> {
  await loadModel(file)
  const e = await engine()
  return (await e.request({ type: 'replay', file, lang, chunks })) as string
}

/** Finish the session and return its full transcript. */
export async function stopSession(): Promise<string> {
  const e = await engine()
  return (await e.request({ type: 'stop' })) as string
}

export interface LanguageGuess {
  lang: string
  p: number
  top: { lang: string; p: number }[]
}

/** Spoken-language identification; `minSec` is the least speech (VAD, pauses excluded) required. */
export async function detectLanguage(pcm16k: Float32Array, sec: number): Promise<LanguageGuess | null> {
  const e = await engine()
  return (await e.request({ type: 'lid', x: pcm16k, sec })) as LanguageGuess | null
}
