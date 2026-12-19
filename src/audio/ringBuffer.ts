/** Fixed-size mono ring buffer addressed by absolute sample index since the stream started. */
export class RingBuffer {
  private readonly data: Float32Array;
  /** Total samples ever written; also the absolute index of the next write. */
  written = 0;

  constructor(readonly capacity: number) {
    this.data = new Float32Array(capacity);
  }

  /** Append samples, overwriting the oldest. */
  push(frame: Float32Array): void {
    for (let i = 0; i < frame.length; i++) this.data[(this.written + i) % this.capacity] = frame[i]!;
    this.written += frame.length;
  }

  /** Copy `[start, end)`. Samples outside what is held come back as silence. */
  slice(start: number, end: number): Float32Array {
    const out = new Float32Array(end - start);
    const oldest = Math.max(0, this.written - this.capacity);
    for (let i = Math.max(start, oldest); i < Math.min(end, this.written); i++) {
      out[i - start] = this.data[i % this.capacity]!;
    }
    return out;
  }
}
