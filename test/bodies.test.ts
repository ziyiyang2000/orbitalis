import { describe, expect, it } from "vitest";
import { Bodies } from "../src/sim/bodies";

describe("Bodies", () => {
  it("grows beyond its initial capacity", () => {
    const b = new Bodies(2);
    for (let i = 0; i < 10; i++) b.add({ x: i, y: -i, mass: 1 });
    expect(b.count).toBe(10);
    expect(b.capacity).toBeGreaterThanOrEqual(10);
    expect(b.x[9]).toBe(9);
    expect(b.y[9]).toBe(-9);
  });

  it("removes by swapping with the last body", () => {
    const b = new Bodies();
    b.add({ x: 0, y: 0, mass: 1 });
    b.add({ x: 1, y: 1, mass: 2 });
    b.add({ x: 2, y: 2, mass: 3 });
    expect(b.remove(0)).toBe(2);
    expect(b.count).toBe(2);
    expect(b.x[0]).toBe(2);
    expect(b.mass[0]).toBe(3);
    expect(b.remove(5)).toBe(-1);
    b.remove(1);
    expect(b.count).toBe(1);
  });

  it("computes centre of mass and removes net momentum", () => {
    const b = new Bodies();
    b.add({ x: 0, y: 0, mass: 3, vx: 1, vy: 0 });
    b.add({ x: 4, y: 0, mass: 1, vx: 1, vy: 4 });
    expect(b.centerOfMass()).toEqual([1, 0]);
    b.zeroMomentum();
    let px = 0;
    let py = 0;
    for (let i = 0; i < b.count; i++) {
      px += b.mass[i]! * b.vx[i]!;
      py += b.mass[i]! * b.vy[i]!;
    }
    expect(px).toBeCloseTo(0, 12);
    expect(py).toBeCloseTo(0, 12);
  });

  it("clones independently", () => {
    const b = new Bodies();
    b.add({ x: 1, y: 2, mass: 3 });
    const c = b.clone();
    c.x[0] = 99;
    expect(b.x[0]).toBe(1);
    expect(c.count).toBe(1);
  });
});
