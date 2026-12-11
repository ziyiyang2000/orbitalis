import { describe, expect, it } from "vitest";
import { Rng, hashSeed } from "../src/sim/rng";

describe("Rng", () => {
  it("is deterministic for the same seed", () => {
    const a = new Rng(42);
    const b = new Rng(42);
    for (let i = 0; i < 100; i++) expect(a.next()).toBe(b.next());
  });

  it("produces values in [0, 1)", () => {
    const r = new Rng(7);
    for (let i = 0; i < 10000; i++) {
      const v = r.next();
      expect(v).toBeGreaterThanOrEqual(0);
      expect(v).toBeLessThan(1);
    }
  });

  it("has a roughly uniform mean and gaussian moments", () => {
    const r = new Rng(3);
    let sum = 0;
    let g = 0;
    let g2 = 0;
    const n = 20000;
    for (let i = 0; i < n; i++) {
      sum += r.next();
      const x = r.gaussian();
      g += x;
      g2 += x * x;
    }
    expect(sum / n).toBeCloseTo(0.5, 1);
    expect(g / n).toBeCloseTo(0, 1);
    expect(g2 / n).toBeCloseTo(1, 1);
  });

  it("samples inside the unit disk", () => {
    const r = new Rng(9);
    for (let i = 0; i < 1000; i++) {
      const [x, y] = r.disk();
      expect(x * x + y * y).toBeLessThanOrEqual(1);
    }
  });

  it("hashes strings stably", () => {
    expect(hashSeed("orbitalis")).toBe(hashSeed("orbitalis"));
    expect(hashSeed("a")).not.toBe(hashSeed("b"));
  });
});
