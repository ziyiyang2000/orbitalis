import type { Bodies } from "./bodies";

export type Solver = "direct" | "barnes-hut";

export interface GravityParams {
  /** Gravitational constant. */
  G: number;
  /** Plummer softening length; avoids singularities when two bodies get very close. */
  softening: number;
  solver: Solver;
  /** Barnes-Hut opening angle. Smaller = more accurate, slower. Ignored by the direct solver. */
  theta: number;
}

export const defaultGravity: GravityParams = { G: 1, softening: 0.05, solver: "barnes-hut", theta: 0.6 };

/**
 * Exact O(n²) accelerations with Plummer softening:
 *   a_i = Σ_j G m_j (r_j − r_i) / (|r_j − r_i|² + ε²)^{3/2}
 */
export function computeAccelerationsDirect(b: Bodies, G: number, softening: number): void {
  const n = b.count;
  const { x, y, mass, ax, ay } = b;
  ax.fill(0, 0, n);
  ay.fill(0, 0, n);
  const eps2 = softening * softening;
  for (let i = 0; i < n; i++) {
    const xi = x[i]!;
    const yi = y[i]!;
    let axi = 0;
    let ayi = 0;
    for (let j = i + 1; j < n; j++) {
      const dx = x[j]! - xi;
      const dy = y[j]! - yi;
      const r2 = dx * dx + dy * dy + eps2;
      if (r2 === 0) continue; // exactly coincident bodies with zero softening: skip the undefined force
      const inv = 1 / Math.sqrt(r2);
      const inv3 = inv * inv * inv;
      const fi = G * inv3;
      ax[j] = ax[j]! - mass[i]! * fi * dx;
      ay[j] = ay[j]! - mass[i]! * fi * dy;
      axi += mass[j]! * fi * dx;
      ayi += mass[j]! * fi * dy;
    }
    ax[i] = ax[i]! + axi;
    ay[i] = ay[i]! + ayi;
  }
}

const MAX_DEPTH = 32;

function growF64(a: Float64Array, cap: number): Float64Array {
  const n = new Float64Array(cap);
  n.set(a);
  return n;
}
function growI32(a: Int32Array, cap: number): Int32Array {
  const n = new Int32Array(cap);
  n.set(a);
  return n;
}

/**
 * Barnes-Hut quadtree stored in flat arrays. Nodes come from a pool that is reused between
 * steps, so building the tree every step allocates almost nothing.
 *
 * Leaf kinds: `body[k] >= 0` → single body; `body[k] === -1` → internal node or empty;
 * `body[k] === -2` → bucket of (nearly) coincident bodies that reached MAX_DEPTH.
 */
export class QuadTree {
  private cx: Float64Array<ArrayBufferLike> = new Float64Array(0);
  private cy: Float64Array<ArrayBufferLike> = new Float64Array(0);
  private half: Float64Array<ArrayBufferLike> = new Float64Array(0);
  private mass: Float64Array<ArrayBufferLike> = new Float64Array(0);
  private mx: Float64Array<ArrayBufferLike> = new Float64Array(0); // centre of mass (bucket: mass-weighted sum until finalised)
  private my: Float64Array<ArrayBufferLike> = new Float64Array(0);
  private body: Int32Array<ArrayBufferLike> = new Int32Array(0);
  private head: Int32Array<ArrayBufferLike> = new Int32Array(0); // bucket: first body index
  private child: Int32Array<ArrayBufferLike> = new Int32Array(0); // 4 entries per node
  private depth: Int32Array<ArrayBufferLike> = new Int32Array(0);
  private next: Int32Array<ArrayBufferLike> = new Int32Array(0); // bucket linked list, indexed by body
  private nodes = 0;
  /** Number of nodes in the last built tree (for diagnostics). */
  nodeCount = 0;

  private alloc(cx: number, cy: number, half: number, depth: number): number {
    if (this.nodes === this.cx.length) {
      const cap = Math.max(64, this.cx.length * 2);
      this.cx = growF64(this.cx, cap);
      this.cy = growF64(this.cy, cap);
      this.half = growF64(this.half, cap);
      this.mass = growF64(this.mass, cap);
      this.mx = growF64(this.mx, cap);
      this.my = growF64(this.my, cap);
      this.body = growI32(this.body, cap);
      this.head = growI32(this.head, cap);
      this.depth = growI32(this.depth, cap);
      this.child = growI32(this.child, cap * 4);
    }
    const k = this.nodes++;
    this.cx[k] = cx;
    this.cy[k] = cy;
    this.half[k] = half;
    this.depth[k] = depth;
    this.mass[k] = 0;
    this.mx[k] = 0;
    this.my[k] = 0;
    this.body[k] = -1;
    this.head[k] = -1;
    this.child.fill(-1, k * 4, k * 4 + 4);
    return k;
  }

  private isLeaf(k: number): boolean {
    const c = k * 4;
    return this.child[c] === -1 && this.child[c + 1] === -1 && this.child[c + 2] === -1 && this.child[c + 3] === -1;
  }

  private quadrant(k: number, x: number, y: number): number {
    return (x >= this.cx[k]! ? 1 : 0) + (y >= this.cy[k]! ? 2 : 0);
  }

  private childFor(k: number, q: number): number {
    const idx = k * 4 + q;
    const existing = this.child[idx]!;
    if (existing !== -1) return existing;
    const h = this.half[k]! / 2;
    const c = this.alloc(this.cx[k]! + (q & 1 ? h : -h), this.cy[k]! + (q & 2 ? h : -h), h, this.depth[k]! + 1);
    this.child[idx] = c;
    return c;
  }

  build(b: Bodies): void {
    this.nodes = 0;
    const n = b.count;
    if (this.next.length < n) this.next = new Int32Array(Math.max(n, this.next.length * 2, 16));
    if (n === 0) {
      this.nodeCount = 0;
      return;
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < n; i++) {
      const xi = b.x[i]!;
      const yi = b.y[i]!;
      if (xi < minX) minX = xi;
      if (xi > maxX) maxX = xi;
      if (yi < minY) minY = yi;
      if (yi > maxY) maxY = yi;
    }
    const half = Math.max(maxX - minX, maxY - minY, 1e-9) / 2 + 1e-9;
    this.alloc((minX + maxX) / 2, (minY + maxY) / 2, half, 0);
    for (let i = 0; i < n; i++) this.insert(i, b);
    this.computeMass(0, b);
    this.nodeCount = this.nodes;
  }

  private bucketAdd(k: number, i: number, b: Bodies): void {
    this.next[i] = this.head[k]!;
    this.head[k] = i;
    this.mass[k] = this.mass[k]! + b.mass[i]!;
    this.mx[k] = this.mx[k]! + b.mass[i]! * b.x[i]!;
    this.my[k] = this.my[k]! + b.mass[i]! * b.y[i]!;
  }

  private insert(i: number, b: Bodies): void {
    let k = 0;
    const px = b.x[i]!;
    const py = b.y[i]!;
    for (;;) {
      if (this.body[k] === -2) {
        this.bucketAdd(k, i, b);
        return;
      }
      if (!this.isLeaf(k)) {
        k = this.childFor(k, this.quadrant(k, px, py));
        continue;
      }
      const existing = this.body[k]!;
      if (existing === -1) {
        this.body[k] = i;
        return;
      }
      if (this.depth[k]! >= MAX_DEPTH) {
        // Too deep to split further: turn this leaf into a bucket.
        this.body[k] = -2;
        this.head[k] = -1;
        this.mass[k] = 0;
        this.mx[k] = 0;
        this.my[k] = 0;
        this.bucketAdd(k, existing, b);
        this.bucketAdd(k, i, b);
        return;
      }
      // Split the leaf: move the existing body one level down, then retry with the new body.
      this.body[k] = -1;
      const c = this.childFor(k, this.quadrant(k, b.x[existing]!, b.y[existing]!));
      this.body[c] = existing;
    }
  }

  private computeMass(k: number, b: Bodies): void {
    const kind = this.body[k]!;
    if (kind === -2) {
      const m = this.mass[k]!;
      if (m > 0) {
        this.mx[k] = this.mx[k]! / m;
        this.my[k] = this.my[k]! / m;
      } else {
        // All bodies massless: use the plain average.
        let cnt = 0;
        let sx = 0;
        let sy = 0;
        for (let i = this.head[k]!; i !== -1; i = this.next[i]!) {
          cnt++;
          sx += b.x[i]!;
          sy += b.y[i]!;
        }
        this.mx[k] = sx / cnt;
        this.my[k] = sy / cnt;
      }
      return;
    }
    if (kind >= 0) {
      this.mass[k] = b.mass[kind]!;
      this.mx[k] = b.x[kind]!;
      this.my[k] = b.y[kind]!;
      return;
    }
    let m = 0;
    let sx = 0;
    let sy = 0;
    for (let q = 0; q < 4; q++) {
      const c = this.child[k * 4 + q]!;
      if (c === -1) continue;
      this.computeMass(c, b);
      const cm = this.mass[c]!;
      m += cm;
      sx += cm * this.mx[c]!;
      sy += cm * this.my[c]!;
    }
    this.mass[k] = m;
    if (m > 0) {
      this.mx[k] = sx / m;
      this.my[k] = sy / m;
    } else {
      this.mx[k] = this.cx[k]!;
      this.my[k] = this.cy[k]!;
    }
  }

  private stack: Int32Array<ArrayBufferLike> = new Int32Array(1024);

  /**
   * Acceleration on body i. A node is replaced by its centre of mass when
   * s / d < theta (s = side length, d = distance to the centre of mass), unless the
   * node contains the body itself.
   */
  accelerate(i: number, b: Bodies, G: number, softening: number, theta: number, out: [number, number]): void {
    let axi = 0;
    let ayi = 0;
    const px = b.x[i]!;
    const py = b.y[i]!;
    const eps2 = softening * softening;
    let sp = 0;
    if (this.nodes > 0) this.stack[sp++] = 0;
    while (sp > 0) {
      const k = this.stack[--sp]!;
      const m = this.mass[k]!;
      const kind = this.body[k]!;
      if (kind === i) continue;
      if (m === 0 && kind !== -2) continue;
      const dx = this.mx[k]! - px;
      const dy = this.my[k]! - py;
      const d2 = dx * dx + dy * dy;
      const s = this.half[k]! * 2;
      const leaf = kind >= 0 || kind === -2;
      if (leaf || (s * s < theta * theta * d2 && !this.contains(k, px, py))) {
        if (kind === -2) {
          // Sum the bucket exactly, skipping the body itself.
          for (let j = this.head[k]!; j !== -1; j = this.next[j]!) {
            if (j === i) continue;
            const bx = b.x[j]! - px;
            const by = b.y[j]! - py;
            const r2 = bx * bx + by * by + eps2;
            if (r2 === 0) continue;
            const inv = 1 / Math.sqrt(r2);
            const f = G * b.mass[j]! * inv * inv * inv;
            axi += f * bx;
            ayi += f * by;
          }
          continue;
        }
        const r2 = d2 + eps2;
        const inv = 1 / Math.sqrt(r2);
        const f = G * m * inv * inv * inv;
        axi += f * dx;
        ayi += f * dy;
        continue;
      }
      for (let q = 0; q < 4; q++) {
        const c = this.child[k * 4 + q]!;
        if (c !== -1) {
          if (sp === this.stack.length) this.stack = growI32(this.stack, this.stack.length * 2);
          this.stack[sp++] = c;
        }
      }
    }
    out[0] = axi;
    out[1] = ayi;
  }

  private contains(k: number, x: number, y: number): boolean {
    const h = this.half[k]!;
    return Math.abs(x - this.cx[k]!) <= h && Math.abs(y - this.cy[k]!) <= h;
  }

  /** Node squares as [x0, y0, size, ...] for the optional tree overlay. */
  nodeSquares(): Float64Array {
    const out = new Float64Array(this.nodes * 3);
    for (let k = 0; k < this.nodes; k++) {
      const h = this.half[k]!;
      out[k * 3] = this.cx[k]! - h;
      out[k * 3 + 1] = this.cy[k]! - h;
      out[k * 3 + 2] = h * 2;
    }
    return out;
  }
}

const sharedTree = new QuadTree();

export function computeAccelerationsBarnesHut(
  b: Bodies,
  G: number,
  softening: number,
  theta: number,
  tree: QuadTree = sharedTree,
): void {
  tree.build(b);
  const out: [number, number] = [0, 0];
  for (let i = 0; i < b.count; i++) {
    tree.accelerate(i, b, G, softening, theta, out);
    b.ax[i] = out[0];
    b.ay[i] = out[1];
  }
}

export function computeAccelerations(b: Bodies, p: GravityParams, tree?: QuadTree): void {
  if (p.solver === "direct" || p.theta <= 0) computeAccelerationsDirect(b, p.G, p.softening);
  else computeAccelerationsBarnesHut(b, p.G, p.softening, p.theta, tree);
}

/**
 * Total energy: kinetic + softened potential.
 *   K = Σ ½ m v²,   U = −Σ_{i<j} G m_i m_j / sqrt(r_ij² + ε²)
 * The potential matches the softened force law, so a symplectic integrator keeps it nearly constant.
 */
export function totalEnergy(
  b: Bodies,
  G: number,
  softening: number,
): { kinetic: number; potential: number; total: number } {
  let kinetic = 0;
  let potential = 0;
  const eps2 = softening * softening;
  for (let i = 0; i < b.count; i++) {
    kinetic += 0.5 * b.mass[i]! * (b.vx[i]! * b.vx[i]! + b.vy[i]! * b.vy[i]!);
    for (let j = i + 1; j < b.count; j++) {
      const dx = b.x[j]! - b.x[i]!;
      const dy = b.y[j]! - b.y[i]!;
      potential -= (G * b.mass[i]! * b.mass[j]!) / Math.sqrt(dx * dx + dy * dy + eps2);
    }
  }
  return { kinetic, potential, total: kinetic + potential };
}

/** Total angular momentum about the origin (z component). */
export function angularMomentum(b: Bodies): number {
  let l = 0;
  for (let i = 0; i < b.count; i++) l += b.mass[i]! * (b.x[i]! * b.vy[i]! - b.y[i]! * b.vx[i]!);
  return l;
}
