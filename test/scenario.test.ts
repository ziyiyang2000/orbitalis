import { describe, expect, it } from "vitest";
import { Bodies } from "../src/sim/bodies";
import { parseScenario, toScenario, ScenarioError } from "../src/sim/scenario";
import { presets, presetById, circularSpeed, seedFromText } from "../src/sim/presets";
import { Simulation } from "../src/sim/simulation";
import { Trails } from "../src/sim/trails";
import { Camera } from "../src/render/camera";

const settings = { G: 1, softening: 0.2, dt: 0.01, solver: "barnes-hut", theta: 0.6, integrator: "leapfrog" } as const;

describe("scenario JSON", () => {
  it("round-trips bodies and settings", () => {
    const b = new Bodies();
    b.add({ x: 1.5, y: -2, vx: 0.25, vy: 3, mass: 4, radius: 1, hue: 42, light: 0.8 });
    b.add({ x: 0, y: 0, mass: 10 });
    const json = JSON.stringify(toScenario(b, settings, "demo"));
    const parsed = parseScenario(json);
    expect(parsed.bodies.count).toBe(2);
    expect(parsed.bodies.x[0]).toBeCloseTo(1.5);
    expect(parsed.bodies.vy[0]).toBeCloseTo(3);
    expect(parsed.bodies.hue[0]).toBeCloseTo(42);
    expect(parsed.settings).toEqual(settings);
    expect(parsed.name).toBe("demo");
  });

  it("rejects invalid input with readable errors", () => {
    expect(() => parseScenario("{")).toThrow(ScenarioError);
    expect(() => parseScenario("[]")).toThrow(/Not an Orbitalis scenario/);
    expect(() => parseScenario("5")).toThrow(/JSON object/);
    expect(() => parseScenario("{}")).toThrow(/Not an Orbitalis scenario/);
    expect(() => parseScenario(JSON.stringify({ format: "orbitalis-scenario", version: 2 }))).toThrow(/version/);
    const bad = {
      format: "orbitalis-scenario",
      version: 1,
      bodies: { x: [1], y: [1, 2], vx: [0], vy: [0], mass: [1] },
    };
    expect(() => parseScenario(JSON.stringify(bad))).toThrow(/"y"/);
    const neg = { format: "orbitalis-scenario", version: 1, bodies: { x: [1], y: [1], vx: [0], vy: [0], mass: [-1] } };
    expect(() => parseScenario(JSON.stringify(neg))).toThrow(/non-negative/);
    const badSetting = {
      format: "orbitalis-scenario",
      version: 1,
      bodies: { x: [], y: [], vx: [], vy: [], mass: [] },
      settings: { dt: -1 },
    };
    expect(() => parseScenario(JSON.stringify(badSetting))).toThrow(/dt/);
    const badSolver = { ...badSetting, settings: { solver: "magic" } };
    expect(() => parseScenario(JSON.stringify(badSolver))).toThrow(/solver/);
  });

  it("fills optional visual arrays with defaults", () => {
    const raw = { format: "orbitalis-scenario", version: 1, bodies: { x: [1], y: [2], vx: [0], vy: [0], mass: [8] } };
    const p = parseScenario(JSON.stringify(raw));
    expect(p.bodies.radius[0]).toBeCloseTo(2);
    expect(p.settings.integrator).toBe("leapfrog");
  });
});

describe("presets", () => {
  it("builds every preset deterministically with finite values", () => {
    for (const p of presets) {
      const a = new Bodies();
      const b = new Bodies();
      const count = Math.min(p.count, 300);
      p.build(a, { count, seed: 5, G: 1, softening: p.softening });
      p.build(b, { count, seed: 5, G: 1, softening: p.softening });
      expect(a.count).toBeGreaterThan(0);
      expect(Array.from(a.x.subarray(0, a.count))).toEqual(Array.from(b.x.subarray(0, b.count)));
      for (let i = 0; i < a.count; i++) {
        expect(Number.isFinite(a.x[i]! + a.y[i]! + a.vx[i]! + a.vy[i]!)).toBe(true);
        expect(a.mass[i]).toBeGreaterThan(0);
      }
    }
  });

  it("looks presets up by id", () => {
    expect(presetById("figure8")?.name).toMatch(/Figure-eight/);
    expect(presetById("nope")).toBeUndefined();
  });

  it("computes circular speed close to sqrt(GM/r) without softening", () => {
    expect(circularSpeed(100, 4, 0)).toBeCloseTo(5, 12);
    expect(circularSpeed(100, 4, 1)).toBeLessThan(5);
  });

  it("parses numeric and text seeds", () => {
    expect(seedFromText("12")).toBe(12);
    expect(seedFromText("abc")).toBe(seedFromText("abc"));
  });
});

describe("Simulation", () => {
  it("loads presets, steps and reports diagnostics", () => {
    const s = new Simulation();
    s.loadPreset("binary", { count: 100, seed: 3 });
    expect(s.bodies.count).toBe(102);
    s.step(10);
    const d = s.diagnostics();
    expect(d.steps).toBe(10);
    expect(d.time).toBeCloseTo(0.2);
    expect(Number.isFinite(d.energy)).toBe(true);
    expect(Math.abs(d.energyDrift)).toBeLessThan(0.01);
  });

  it("switches integrators and loads custom bodies", () => {
    const s = new Simulation();
    s.setIntegrator("rk4");
    expect(s.stepper.kind).toBe("rk4");
    const b = new Bodies();
    b.add({ x: 0, y: 0, mass: 1 });
    s.loadBodies(b, { dt: 0.005, integrator: "euler" });
    expect(s.presetId).toBe("custom");
    expect(s.config.dt).toBe(0.005);
    expect(s.stepper.kind).toBe("euler");
    s.step(3);
    expect(s.steps).toBe(3);
  });
});

describe("Trails", () => {
  it("returns samples from newest to oldest and wraps around", () => {
    const t = new Trails(4, 3, 1);
    const out: [number, number] = [0, 0];
    for (let k = 0; k < 5; k++) t.record(2, [k, k + 10], [0, 0]);
    expect(t.samples).toBe(3);
    expect(t.get(0, 0, out)).toBe(true);
    expect(out[0]).toBe(4);
    expect(t.get(1, 2, out)).toBe(true);
    expect(out[0]).toBe(12);
    expect(t.get(0, 3, out)).toBe(false);
  });

  it("respects stride and marks missing bodies", () => {
    const t = new Trails(4, 5, 2);
    const out: [number, number] = [0, 0];
    t.maybeRecord(1, [1], [1]);
    t.maybeRecord(1, [2], [2]);
    t.maybeRecord(1, [3], [3]);
    expect(t.samples).toBe(2);
    expect(t.get(3, 0, out)).toBe(false);
    t.clear();
    expect(t.samples).toBe(0);
  });
});

describe("Camera", () => {
  it("round-trips world and screen coordinates", () => {
    const c = new Camera();
    c.resize(800, 600);
    c.x = 3;
    c.y = -2;
    c.zoom = 7;
    const sx = c.worldToScreenX(5);
    const sy = c.worldToScreenY(9);
    expect(c.screenToWorldX(sx)).toBeCloseTo(5);
    expect(c.screenToWorldY(sy)).toBeCloseTo(9);
  });

  it("keeps the point under the cursor fixed while zooming", () => {
    const c = new Camera();
    c.resize(800, 600);
    const before = [c.screenToWorldX(200), c.screenToWorldY(150)];
    c.zoomAt(200, 150, 2.5);
    expect(c.screenToWorldX(200)).toBeCloseTo(before[0]!);
    expect(c.screenToWorldY(150)).toBeCloseTo(before[1]!);
  });

  it("pans and fits", () => {
    const c = new Camera();
    c.resize(800, 600);
    c.panBy(70, 0);
    expect(c.x).toBeCloseTo(-70 / 8);
    c.fit(50);
    expect(c.zoom).toBeCloseTo((300 / 50) * 0.95);
  });
});
