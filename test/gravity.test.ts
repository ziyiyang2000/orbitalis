import { describe, expect, it } from "vitest";
import { Bodies } from "../src/sim/bodies";
import {
  QuadTree,
  computeAccelerationsBarnesHut,
  computeAccelerationsDirect,
  totalEnergy,
  angularMomentum,
} from "../src/sim/gravity";
import { Rng } from "../src/sim/rng";

function cloud(n: number, seed = 1, spread = 10): Bodies {
  const rng = new Rng(seed);
  const b = new Bodies(n);
  for (let i = 0; i < n; i++) {
    const [x, y] = rng.disk();
    b.add({ x: x * spread, y: y * spread, mass: rng.range(0.1, 3) });
  }
  return b;
}

describe("direct gravity", () => {
  it("matches Newton's law for two bodies", () => {
    const b = new Bodies();
    b.add({ x: 0, y: 0, mass: 2 });
    b.add({ x: 3, y: 4, mass: 5 });
    computeAccelerationsDirect(b, 1, 0);
    // distance 5, |a1| = G m2 / r^2 = 5/25 = 0.2, direction (3,4)/5
    expect(b.ax[0]).toBeCloseTo(0.2 * 0.6, 12);
    expect(b.ay[0]).toBeCloseTo(0.2 * 0.8, 12);
    // |a2| = G m1 / r^2 = 2/25 = 0.08
    expect(b.ax[1]).toBeCloseTo(-0.08 * 0.6, 12);
    expect(b.ay[1]).toBeCloseTo(-0.08 * 0.8, 12);
  });

  it("conserves momentum: Σ m a = 0", () => {
    const b = cloud(200);
    computeAccelerationsDirect(b, 1, 0.1);
    let px = 0;
    let py = 0;
    for (let i = 0; i < b.count; i++) {
      px += b.mass[i]! * b.ax[i]!;
      py += b.mass[i]! * b.ay[i]!;
    }
    expect(px).toBeCloseTo(0, 9);
    expect(py).toBeCloseTo(0, 9);
  });

  it("is finite for coincident bodies thanks to softening", () => {
    const b = new Bodies();
    b.add({ x: 1, y: 1, mass: 1 });
    b.add({ x: 1, y: 1, mass: 1 });
    computeAccelerationsDirect(b, 1, 0);
    expect(Number.isFinite(b.ax[0])).toBe(true);
  });
});

describe("Barnes-Hut", () => {
  it("builds a tree containing every body", () => {
    const b = cloud(500);
    const tree = new QuadTree();
    tree.build(b);
    expect(tree.nodeCount).toBeGreaterThan(b.count);
    // With theta = 0 every interaction is exact.
    computeAccelerationsBarnesHut(b, 1, 0.05, 0, tree);
    const ref = b.clone();
    computeAccelerationsDirect(ref, 1, 0.05);
    for (let i = 0; i < b.count; i++) {
      expect(b.ax[i]).toBeCloseTo(ref.ax[i]!, 9);
      expect(b.ay[i]).toBeCloseTo(ref.ay[i]!, 9);
    }
  });

  it("approximates the direct solver with small error at theta = 0.5", () => {
    const b = cloud(1500, 5, 20);
    const ref = b.clone();
    computeAccelerationsDirect(ref, 1, 0.1);
    computeAccelerationsBarnesHut(b, 1, 0.1, 0.5);
    let err = 0;
    let mag = 0;
    for (let i = 0; i < b.count; i++) {
      err += (b.ax[i]! - ref.ax[i]!) ** 2 + (b.ay[i]! - ref.ay[i]!) ** 2;
      mag += ref.ax[i]! ** 2 + ref.ay[i]! ** 2;
    }
    expect(Math.sqrt(err / mag)).toBeLessThan(0.01);
  });

  it("gets more accurate as theta decreases", () => {
    const rms = (theta: number) => {
      const b = cloud(800, 11, 20);
      const ref = b.clone();
      computeAccelerationsDirect(ref, 1, 0.1);
      computeAccelerationsBarnesHut(b, 1, 0.1, theta);
      let err = 0;
      let mag = 0;
      for (let i = 0; i < b.count; i++) {
        err += (b.ax[i]! - ref.ax[i]!) ** 2 + (b.ay[i]! - ref.ay[i]!) ** 2;
        mag += ref.ax[i]! ** 2 + ref.ay[i]! ** 2;
      }
      return Math.sqrt(err / mag);
    };
    expect(rms(0.3)).toBeLessThan(rms(0.9));
  });

  it("handles coincident and duplicate positions without infinite recursion", () => {
    const b = new Bodies();
    for (let i = 0; i < 50; i++) b.add({ x: 2, y: 2, mass: 1 });
    b.add({ x: 5, y: 2, mass: 1 });
    computeAccelerationsBarnesHut(b, 1, 0.1, 0.5);
    for (let i = 0; i < b.count; i++) expect(Number.isFinite(b.ax[i]!)).toBe(true);
    // The body at x=5 is pulled toward the cluster.
    expect(b.ax[50]).toBeLessThan(0);
  });

  it("works with zero bodies and one body", () => {
    const b = new Bodies();
    computeAccelerationsBarnesHut(b, 1, 0, 0.5);
    b.add({ x: 0, y: 0, mass: 1 });
    computeAccelerationsBarnesHut(b, 1, 0, 0.5);
    expect(b.ax[0]).toBe(0);
  });
});

describe("diagnostics", () => {
  it("computes softened potential energy", () => {
    const b = new Bodies();
    b.add({ x: 0, y: 0, mass: 2, vx: 1 });
    b.add({ x: 3, y: 4, mass: 5 });
    const e = totalEnergy(b, 1, 0);
    expect(e.kinetic).toBeCloseTo(1, 12);
    expect(e.potential).toBeCloseTo(-2, 12);
    expect(e.total).toBeCloseTo(-1, 12);
  });

  it("computes angular momentum", () => {
    const b = new Bodies();
    b.add({ x: 1, y: 0, mass: 2, vy: 3 });
    expect(angularMomentum(b)).toBe(6);
  });
});
