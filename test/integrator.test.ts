import { describe, expect, it } from "vitest";
import { Bodies } from "../src/sim/bodies";
import type { GravityParams } from "../src/sim/gravity";
import { totalEnergy, angularMomentum } from "../src/sim/gravity";
import { Leapfrog, RK4, SemiImplicitEuler, createStepper, type Stepper } from "../src/sim/integrator";
import { presetById } from "../src/sim/presets";

const direct: GravityParams = { G: 1, softening: 0, solver: "direct", theta: 0 };

/** Two-body circular orbit: heavy star at rest (approximately) and a planet. */
function twoBody(): Bodies {
  const b = new Bodies();
  const M = 100;
  const r = 10;
  const v = Math.sqrt(M / r);
  b.add({ x: 0, y: 0, mass: M });
  b.add({ x: r, y: 0, vy: v, mass: 1e-6 });
  b.zeroMomentum();
  return b;
}

function maxEnergyDrift(stepper: Stepper, b: Bodies, dt: number, steps: number, p = direct): number {
  const e0 = totalEnergy(b, p.G, p.softening).total;
  let worst = 0;
  for (let k = 0; k < steps; k++) {
    stepper.step(b, dt, p);
    const e = totalEnergy(b, p.G, p.softening).total;
    worst = Math.max(worst, Math.abs((e - e0) / e0));
  }
  return worst;
}

describe("integrators", () => {
  it("creates each kind", () => {
    expect(createStepper("rk4").kind).toBe("rk4");
    expect(createStepper("euler").kind).toBe("euler");
    expect(createStepper("leapfrog").kind).toBe("leapfrog");
  });

  it("leapfrog keeps a circular orbit circular", () => {
    const b = twoBody();
    const lf = new Leapfrog();
    const period = 2 * Math.PI * Math.sqrt(1000 / 100);
    const steps = 2000;
    for (let k = 0; k < steps; k++) lf.step(b, (period * 10) / steps, direct);
    const r = Math.hypot(b.x[1]! - b.x[0]!, b.y[1]! - b.y[0]!);
    expect(r).toBeCloseTo(10, 3);
  });

  it("leapfrog energy error stays bounded while Euler drifts", () => {
    const period = 2 * Math.PI * Math.sqrt(10);
    const dt = period / 200;
    const lf = maxEnergyDrift(new Leapfrog(), twoBody(), dt, 200 * 50);
    const eu = maxEnergyDrift(new SemiImplicitEuler(), twoBody(), dt, 200 * 50);
    expect(lf).toBeLessThan(1e-3);
    expect(eu).toBeGreaterThan(lf * 10);
  });

  it("RK4 is accurate on a circular orbit", () => {
    const period = 2 * Math.PI * Math.sqrt(10);
    const drift = maxEnergyDrift(new RK4(), twoBody(), period / 200, 200 * 20);
    expect(drift).toBeLessThan(1e-6);
  });

  it("leapfrog is reversible: stepping forward then backward returns to the start", () => {
    const b = presetById("figure8")!;
    const bodies = new Bodies();
    b.build(bodies, { count: 3, seed: 1, G: 1, softening: 0 });
    const x0 = Array.from(bodies.x.subarray(0, 3));
    const lf = new Leapfrog();
    for (let k = 0; k < 500; k++) lf.step(bodies, 0.001, direct);
    lf.invalidate();
    for (let k = 0; k < 500; k++) lf.step(bodies, -0.001, direct);
    for (let i = 0; i < 3; i++) expect(bodies.x[i]).toBeCloseTo(x0[i]!, 9);
  });

  it("figure-eight choreography returns to its initial state after one period", () => {
    const bodies = new Bodies();
    presetById("figure8")!.build(bodies, { count: 3, seed: 1, G: 1, softening: 0 });
    const start = [0, 1, 2].map((i) => [bodies.x[i]!, bodies.y[i]!]);
    const period = 6.32591398;
    const steps = 6326;
    const rk = new RK4();
    for (let k = 0; k < steps; k++) rk.step(bodies, period / steps, direct);
    for (let i = 0; i < 3; i++) {
      expect(bodies.x[i]).toBeCloseTo(start[i]![0]!, 3);
      expect(bodies.y[i]).toBeCloseTo(start[i]![1]!, 3);
    }
  });

  it("conserves angular momentum", () => {
    const bodies = new Bodies();
    presetById("cluster")!.build(bodies, { count: 200, seed: 2, G: 1, softening: 0.3 });
    // Give the cluster some spin.
    for (let i = 0; i < bodies.count; i++) {
      bodies.vx[i] = -bodies.y[i]! * 0.02;
      bodies.vy[i] = bodies.x[i]! * 0.02;
    }
    const l0 = angularMomentum(bodies);
    const lf = new Leapfrog();
    const p = { ...direct, softening: 0.3 };
    for (let k = 0; k < 500; k++) lf.step(bodies, 0.01, p);
    expect(angularMomentum(bodies)).toBeCloseTo(l0, 8);
  });

  it("Barnes-Hut dynamics stay close to direct dynamics for a short run", () => {
    const a = new Bodies();
    presetById("galaxy")!.build(a, { count: 400, seed: 4, G: 1, softening: 0.5 });
    const b = a.clone();
    const pBH: GravityParams = { G: 1, softening: 0.5, solver: "barnes-hut", theta: 0.4 };
    const la = new Leapfrog();
    const lb = new Leapfrog();
    for (let k = 0; k < 100; k++) {
      la.step(a, 0.02, direct.softening === 0 ? { ...direct, softening: 0.5 } : direct);
      lb.step(b, 0.02, pBH);
    }
    let err = 0;
    let scale = 0;
    for (let i = 0; i < a.count; i++) {
      err += (a.x[i]! - b.x[i]!) ** 2 + (a.y[i]! - b.y[i]!) ** 2;
      scale += a.x[i]! ** 2 + a.y[i]! ** 2;
    }
    expect(Math.sqrt(err / scale)).toBeLessThan(0.02);
  });
});
