/**
 * Memory-bounded capture of a text stream.
 *
 * Shell output used to be accumulated with `stdout += chunk` and truncated only
 * after the command ended — a `yes`, a giant `cat`, or a chatty test run pushed
 * the whole thing through the heap first and could kill the process (OOM).
 *
 * This keeps a head and a rolling tail, each capped, and counts what was
 * dropped. Memory use is O(cap), no matter how much a command writes.
 */

export const DEFAULT_CAPTURE_BYTES = 2 * 1024 * 1024

export class BoundedTextCapture {
  private readonly halfBytes: number
  private headChunks: string[] = []
  private headBytes = 0
  private tailChunks: string[] = []
  private tailBytes = 0
  private droppedBytes = 0
  private droppedChunks = 0

  constructor(maxBytes: number = DEFAULT_CAPTURE_BYTES) {
    const half = Math.max(1, Math.floor(maxBytes / 2))
    this.halfBytes = half
  }

  /** Append a decoded chunk. Memory stays bounded. */
  append(text: string): void {
    if (!text) return

    if (this.headBytes < this.halfBytes) {
      const room = this.halfBytes - this.headBytes
      if (text.length <= room) {
        this.headChunks.push(text)
        this.headBytes += text.length
        return
      }
      this.headChunks.push(text.slice(0, room))
      this.headBytes += room
      text = text.slice(room)
    }

    this.tailChunks.push(text)
    this.tailBytes += text.length
    while (this.tailBytes > this.halfBytes && this.tailChunks.length > 1) {
      const dropped = this.tailChunks.shift()!
      this.tailBytes -= dropped.length
      this.droppedBytes += dropped.length
      this.droppedChunks += 1
    }
    if (this.tailBytes > this.halfBytes) {
      // A single chunk bigger than the tail budget: keep only its end.
      const only = this.tailChunks[0]!
      const keep = only.slice(-this.halfBytes)
      this.droppedBytes += only.length - keep.length
      this.droppedChunks += 1
      this.tailChunks = [keep]
      this.tailBytes = keep.length
    }
  }

  /** True once anything has been dropped. */
  get truncated(): boolean {
    return this.droppedBytes > 0
  }

  get droppedByteCount(): number {
    return this.droppedBytes
  }

  /** Full text while nothing was dropped, else head + marker + tail. */
  toString(): string {
    const head = this.headChunks.join('')
    const tail = this.tailChunks.join('')
    if (!this.truncated) return head + tail
    return `${head}\n[... ${this.droppedBytes} bytes of output omitted ...]\n${tail}`
  }
}

/**
 * Rolling budget for streamed progress callbacks (live UI feed).
 *
 * Every progress message becomes a persisted event, so an unbounded stream
 * would bloat the database as much as the heap. Past the budget a single
 * notice is forwarded, then silence.
 */
export class ProgressBudget {
  private used = 0
  private notified = false

  constructor(private readonly maxBytes: number = DEFAULT_CAPTURE_BYTES) {}

  /** Returns the text to forward, or null once the budget is exhausted. */
  take(text: string): string | null {
    if (this.used + text.length <= this.maxBytes) {
      this.used += text.length
      return text
    }
    if (!this.notified) {
      this.notified = true
      return '\n[output truncated — further output is not streamed]\n'
    }
    return null
  }
}
