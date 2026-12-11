import type { Bodies } from "./bodies";
import { computeAccelerations, type GravityParams, QuadTree } from "./gravity";

export type IntegratorKind = "leapfrog" | "rk4" | "euler";

export interface Stepper {
  readonly kind: IntegratorKind;
  /** Advance the system by dt. */
  step(b: Bodies, dt: number, p: GravityParams): void;
  /** Forget cached accelerations (call after bodies are added, removed or edited). */
  invalidate(): void;
}

/**
 * Kick–drift–kick leapfrog (velocity Verlet). Second order, symplectic: the energy error
 * stays bounded instead of drifting, which is what keeps orbits stable over long runs.
 */
export class Leapfrog implements Stepper {
  readonly kind = "leapfrog" as const;
  private valid = false;
  private tree = new QuadTree();

  invalidate(): void {
    this.valid = false;
  }

  step(b: Bodies, dt: number, p: GravityParams): void {
    const n = b.count;
    if (!this.valid) {
      computeAccelerations(b, p, this.tree);
      this.valid = true;
    }
    const half = dt / 2;
    for (let i = 0; i < n; i++) {
      b.vx[i] = b.vx[i]! + b.ax[i]! * half;
      b.vy[i] = b.vy[i]! + b.ay[i]! * half;
      b.x[i] = b.x[i]! + b.vx[i]! * dt;
      b.y[i] = b.y[i]! + b.vy[i]! * dt;
    }
    computeAccelerations(b, p, this.tree);
    for (let i = 0; i < n; i++) {
      b.vx[i] = b.vx[i]! + b.ax[i]! * half;
      b.vy[i] = b.vy[i]! + b.ay[i]! * half;
    }
  }
}

/** Classic fourth-order Runge–Kutta. Very accurate per step but not symplectic. */
export class RK4 implements Stepper {
  readonly kind = "rk4" as const;
  private tree = new QuadTree();
  private scratch = new Float64Array(0);

  invalidate(): void {}

  step(b: Bodies, dt: number, p: GravityParams): void {
    const n = b.count;
    // Layout: x0 y0 vx0 vy0 | k1..k4 positions/velocities → 4n + 16n = 20n
    if (this.scratch.length < 20 * n) this.scratch = new Float64Array(20 * n);
    const s = this.scratch;
    const X0 = 0;
    const Y0 = n;
    const VX0 = 2 * n;
    const VY0 = 3 * n;
    for (let i = 0; i < n; i++) {
      s[X0 + i] = b.x[i]!;
      s[Y0 + i] = b.y[i]!;
      s[VX0 + i] = b.vx[i]!;
      s[VY0 + i] = b.vy[i]!;
    }
    const kBase = 4 * n;
    // Each stage k stores (dx, dy, dvx, dvy) = (vx, vy, ax, ay) * dt, 4n per stage.
    const stage = (k: number, scale: number, from: number) => {
      const o = kBase + k * 4 * n;
      if (from >= 0) {
        const prev = kBase + from * 4 * n;
        for (let i = 0; i < n; i++) {
          b.x[i] = s[X0 + i]! + scale * s[prev + i]!;
          b.y[i] = s[Y0 + i]! + scale * s[prev + n + i]!;
          b.vx[i] = s[VX0 + i]! + scale * s[prev + 2 * n + i]!;
          b.vy[i] = s[VY0 + i]! + scale * s[prev + 3 * n + i]!;
        }
      }
      computeAccelerations(b, p, this.tree);
      for (let i = 0; i < n; i++) {
        s[o + i] = b.vx[i]! * dt;
        s[o + n + i] = b.vy[i]! * dt;
        s[o + 2 * n + i] = b.ax[i]! * dt;
        s[o + 3 * n + i] = b.ay[i]! * dt;
      }
    };
    stage(0, 0, -1);
    stage(1, 0.5, 0);
    stage(2, 0.5, 1);
    stage(3, 1, 2);
    for (let i = 0; i < n; i++) {
      let dx = 0;
      let dy = 0;
      let dvx = 0;
      let dvy = 0;
      const w = [1, 2, 2, 1];
      for (let k = 0; k < 4; k++) {
        const o = kBase + k * 4 * n;
        dx += w[k]! * s[o + i]!;
        dy += w[k]! * s[o + n + i]!;
        dvx += w[k]! * s[o + 2 * n + i]!;
        dvy += w[k]! * s[o + 3 * n + i]!;
      }
      b.x[i] = s[X0 + i]! + dx / 6;
      b.y[i] = s[Y0 + i]! + dy / 6;
      b.vx[i] = s[VX0 + i]! + dvx / 6;
      b.vy[i] = s[VY0 + i]! + dvy / 6;
    }
    computeAccelerations(b, p, this.tree);
  }
}

/** Semi-implicit Euler, included for comparison: cheap but gains energy on orbits. */
export class SemiImplicitEuler implements Stepper {
  readonly kind = "euler" as const;
  private tree = new QuadTree();

  invalidate(): void {}

  step(b: Bodies, dt: number, p: GravityParams): void {
    computeAccelerations(b, p, this.tree);
    for (let i = 0; i < b.count; i++) {
      b.vx[i] = b.vx[i]! + b.ax[i]! * dt;
      b.vy[i] = b.vy[i]! + b.ay[i]! * dt;
      b.x[i] = b.x[i]! + b.vx[i]! * dt;
      b.y[i] = b.y[i]! + b.vy[i]! * dt;
    }
  }
}

export function createStepper(kind: IntegratorKind): Stepper {
  switch (kind) {
    case "rk4":
      return new RK4();
    case "euler":
      return new SemiImplicitEuler();
    default:
      return new Leapfrog();
  }
}
