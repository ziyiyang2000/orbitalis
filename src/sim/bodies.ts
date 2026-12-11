/**
 * Structure-of-arrays storage for the simulated bodies.
 * Typed arrays keep the hot loops cache friendly and make (de)serialisation trivial.
 */
export class Bodies {
  count = 0;
  capacity: number;
  x: Float64Array<ArrayBufferLike>;
  y: Float64Array<ArrayBufferLike>;
  vx: Float64Array<ArrayBufferLike>;
  vy: Float64Array<ArrayBufferLike>;
  ax: Float64Array<ArrayBufferLike>;
  ay: Float64Array<ArrayBufferLike>;
  mass: Float64Array<ArrayBufferLike>;
  /** Visual radius in world units (does not affect physics; collisions are soft via softening). */
  radius: Float32Array<ArrayBufferLike>;
  /** Hue in degrees, used by the renderer. */
  hue: Float32Array<ArrayBufferLike>;
  /** Lightness 0..1, used by the renderer. */
  light: Float32Array<ArrayBufferLike>;

  constructor(capacity = 64) {
    this.capacity = Math.max(1, capacity);
    this.x = new Float64Array(this.capacity);
    this.y = new Float64Array(this.capacity);
    this.vx = new Float64Array(this.capacity);
    this.vy = new Float64Array(this.capacity);
    this.ax = new Float64Array(this.capacity);
    this.ay = new Float64Array(this.capacity);
    this.mass = new Float64Array(this.capacity);
    this.radius = new Float32Array(this.capacity);
    this.hue = new Float32Array(this.capacity);
    this.light = new Float32Array(this.capacity);
  }

  private grow(): void {
    const cap = this.capacity * 2;
    const f64 = (src: Float64Array) => {
      const n = new Float64Array(cap);
      n.set(src);
      return n;
    };
    const f32 = (src: Float32Array) => {
      const n = new Float32Array(cap);
      n.set(src);
      return n;
    };
    this.x = f64(this.x);
    this.y = f64(this.y);
    this.vx = f64(this.vx);
    this.vy = f64(this.vy);
    this.ax = f64(this.ax);
    this.ay = f64(this.ay);
    this.mass = f64(this.mass);
    this.radius = f32(this.radius);
    this.hue = f32(this.hue);
    this.light = f32(this.light);
    this.capacity = cap;
  }

  add(b: {
    x: number;
    y: number;
    vx?: number;
    vy?: number;
    mass: number;
    radius?: number;
    hue?: number;
    light?: number;
  }): number {
    if (this.count === this.capacity) this.grow();
    const i = this.count++;
    this.x[i] = b.x;
    this.y[i] = b.y;
    this.vx[i] = b.vx ?? 0;
    this.vy[i] = b.vy ?? 0;
    this.ax[i] = 0;
    this.ay[i] = 0;
    this.mass[i] = b.mass;
    this.radius[i] = b.radius ?? Math.cbrt(b.mass);
    this.hue[i] = b.hue ?? 210;
    this.light[i] = b.light ?? 0.7;
    return i;
  }

  /** Remove body i by swapping in the last body. Returns the index that moved into i (or -1). */
  remove(i: number): number {
    if (i < 0 || i >= this.count) return -1;
    const last = this.count - 1;
    if (i !== last) {
      for (const arr of [this.x, this.y, this.vx, this.vy, this.ax, this.ay, this.mass] as const) arr[i] = arr[last]!;
      this.radius[i] = this.radius[last]!;
      this.hue[i] = this.hue[last]!;
      this.light[i] = this.light[last]!;
    }
    this.count--;
    return i !== last ? last : -1;
  }

  clear(): void {
    this.count = 0;
  }

  totalMass(): number {
    let m = 0;
    for (let i = 0; i < this.count; i++) m += this.mass[i]!;
    return m;
  }

  centerOfMass(): [number, number] {
    let m = 0;
    let cx = 0;
    let cy = 0;
    for (let i = 0; i < this.count; i++) {
      const mi = this.mass[i]!;
      m += mi;
      cx += mi * this.x[i]!;
      cy += mi * this.y[i]!;
    }
    return m > 0 ? [cx / m, cy / m] : [0, 0];
  }

  /** Subtract the mass-weighted mean velocity so the whole system stays put. */
  zeroMomentum(): void {
    let m = 0;
    let px = 0;
    let py = 0;
    for (let i = 0; i < this.count; i++) {
      const mi = this.mass[i]!;
      m += mi;
      px += mi * this.vx[i]!;
      py += mi * this.vy[i]!;
    }
    if (m === 0) return;
    const vx = px / m;
    const vy = py / m;
    for (let i = 0; i < this.count; i++) {
      this.vx[i] = this.vx[i]! - vx;
      this.vy[i] = this.vy[i]! - vy;
    }
  }

  clone(): Bodies {
    const b = new Bodies(this.capacity);
    b.count = this.count;
    for (const k of ["x", "y", "vx", "vy", "ax", "ay", "mass", "radius", "hue", "light"] as const) {
      (b[k] as Float64Array | Float32Array).set(this[k]);
    }
    return b;
  }
}
