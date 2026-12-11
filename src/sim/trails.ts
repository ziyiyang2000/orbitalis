/**
 * Ring-buffer trail history. Every `stride` simulation steps the positions of the first
 * `capacity` bodies are recorded; the renderer draws fading polylines from this history.
 */
export class Trails {
  length: number;
  capacity: number;
  private data: Float32Array<ArrayBufferLike>;
  private head = 0; // next slot to write
  private filled = 0;
  private counter = 0;
  stride: number;

  constructor(capacity: number, length: number, stride = 1) {
    this.capacity = capacity;
    this.length = length;
    this.stride = stride;
    this.data = new Float32Array(capacity * length * 2);
  }

  clear(): void {
    this.head = 0;
    this.filled = 0;
    this.counter = 0;
  }

  resize(capacity: number, length: number): void {
    this.capacity = capacity;
    this.length = length;
    this.data = new Float32Array(capacity * length * 2);
    this.clear();
  }

  /** Record positions if enough steps have passed since the last sample. */
  maybeRecord(count: number, x: ArrayLike<number>, y: ArrayLike<number>): void {
    if (this.counter++ % this.stride !== 0) return;
    this.record(count, x, y);
  }

  record(count: number, x: ArrayLike<number>, y: ArrayLike<number>): void {
    const n = Math.min(count, this.capacity);
    const base = this.head * this.capacity * 2;
    for (let i = 0; i < n; i++) {
      this.data[base + i * 2] = x[i]!;
      this.data[base + i * 2 + 1] = y[i]!;
    }
    for (let i = n; i < this.capacity; i++) {
      this.data[base + i * 2] = NaN;
      this.data[base + i * 2 + 1] = NaN;
    }
    this.head = (this.head + 1) % this.length;
    if (this.filled < this.length) this.filled++;
  }

  get samples(): number {
    return this.filled;
  }

  /**
   * Position of body i, k samples ago (k = 0 is the newest). Returns false if unavailable.
   */
  get(i: number, k: number, out: [number, number]): boolean {
    if (k >= this.filled || i >= this.capacity) return false;
    const slot = (this.head - 1 - k + this.length * 2) % this.length;
    const idx = (slot * this.capacity + i) * 2;
    const px = this.data[idx]!;
    if (Number.isNaN(px)) return false;
    out[0] = px;
    out[1] = this.data[idx + 1]!;
    return true;
  }
}
