import { Bodies } from "./bodies";
import type { IntegratorKind } from "./integrator";
import type { Solver } from "./gravity";

export interface ScenarioSettings {
  G: number;
  softening: number;
  dt: number;
  solver: Solver;
  theta: number;
  integrator: IntegratorKind;
}

export interface Scenario {
  format: "orbitalis-scenario";
  version: 1;
  name?: string;
  settings: ScenarioSettings;
  bodies: {
    x: number[];
    y: number[];
    vx: number[];
    vy: number[];
    mass: number[];
    radius: number[];
    hue: number[];
    light: number[];
  };
}

const r6 = (v: number) => Math.round(v * 1e6) / 1e6;

export function toScenario(b: Bodies, settings: ScenarioSettings, name?: string): Scenario {
  const pick = (arr: ArrayLike<number>) => Array.from({ length: b.count }, (_, i) => r6(arr[i]!));
  return {
    format: "orbitalis-scenario",
    version: 1,
    ...(name ? { name } : {}),
    settings: { ...settings },
    bodies: {
      x: pick(b.x),
      y: pick(b.y),
      vx: pick(b.vx),
      vy: pick(b.vy),
      mass: pick(b.mass),
      radius: pick(b.radius),
      hue: pick(b.hue),
      light: pick(b.light),
    },
  };
}

export class ScenarioError extends Error {}

function numArray(v: unknown, name: string, n: number): number[] {
  if (!Array.isArray(v) || v.length !== n) throw new ScenarioError(`"${name}" must be an array of length ${n}`);
  for (const x of v)
    if (typeof x !== "number" || !Number.isFinite(x)) throw new ScenarioError(`"${name}" contains a non-finite number`);
  return v as number[];
}

/** Parse and validate a scenario from JSON text. Throws ScenarioError with a readable message. */
export function parseScenario(text: string): { bodies: Bodies; settings: ScenarioSettings; name?: string } {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ScenarioError("File is not valid JSON");
  }
  if (typeof raw !== "object" || raw === null) throw new ScenarioError("Scenario must be a JSON object");
  const o = raw as Record<string, unknown>;
  if (o.format !== "orbitalis-scenario") throw new ScenarioError('Not an Orbitalis scenario (missing "format")');
  if (o.version !== 1) throw new ScenarioError(`Unsupported scenario version: ${String(o.version)}`);
  const bd = o.bodies as Record<string, unknown> | undefined;
  if (!bd || typeof bd !== "object" || !Array.isArray(bd.x)) throw new ScenarioError('Missing "bodies"');
  const n = bd.x.length;
  if (n > 50000) throw new ScenarioError("Scenario has too many bodies (limit 50,000)");
  const x = numArray(bd.x, "x", n);
  const y = numArray(bd.y, "y", n);
  const vx = numArray(bd.vx, "vx", n);
  const vy = numArray(bd.vy, "vy", n);
  const mass = numArray(bd.mass, "mass", n);
  const radius = bd.radius === undefined ? mass.map((m) => Math.cbrt(m)) : numArray(bd.radius, "radius", n);
  const hue = bd.hue === undefined ? mass.map(() => 210) : numArray(bd.hue, "hue", n);
  const light = bd.light === undefined ? mass.map(() => 0.7) : numArray(bd.light, "light", n);
  for (const m of mass) if (m < 0) throw new ScenarioError("Masses must be non-negative");

  const s = (o.settings ?? {}) as Record<string, unknown>;
  const num = (k: string, d: number, min: number, max: number) => {
    const v = s[k];
    if (v === undefined) return d;
    if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
      throw new ScenarioError(`Setting "${k}" is out of range`);
    return v;
  };
  const oneOf = <T extends string>(k: string, allowed: readonly T[], d: T): T => {
    const v = s[k];
    if (v === undefined) return d;
    if (typeof v !== "string" || !allowed.includes(v as T))
      throw new ScenarioError(`Setting "${k}" must be one of ${allowed.join(", ")}`);
    return v as T;
  };
  const settings: ScenarioSettings = {
    G: num("G", 1, 0, 1000),
    softening: num("softening", 0.05, 0, 100),
    dt: num("dt", 0.01, 1e-6, 10),
    theta: num("theta", 0.6, 0, 2),
    solver: oneOf("solver", ["direct", "barnes-hut"] as const, "barnes-hut"),
    integrator: oneOf("integrator", ["leapfrog", "rk4", "euler"] as const, "leapfrog"),
  };
  const bodies = new Bodies(Math.max(16, n));
  for (let i = 0; i < n; i++) {
    bodies.add({
      x: x[i]!,
      y: y[i]!,
      vx: vx[i]!,
      vy: vy[i]!,
      mass: mass[i]!,
      radius: radius[i]!,
      hue: hue[i]!,
      light: light[i]!,
    });
  }
  return { bodies, settings, ...(typeof o.name === "string" ? { name: o.name } : {}) };
}
