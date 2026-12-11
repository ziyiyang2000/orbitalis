import { Bodies } from "./bodies";
import {
  computeAccelerations,
  QuadTree,
  totalEnergy,
  angularMomentum,
  type GravityParams,
  type Solver,
} from "./gravity";
import { createStepper, type IntegratorKind, type Stepper } from "./integrator";
import { presetById, presets } from "./presets";
import { Trails } from "./trails";
import type { ScenarioSettings } from "./scenario";

export interface SimConfig {
  G: number;
  softening: number;
  dt: number;
  solver: Solver;
  theta: number;
  integrator: IntegratorKind;
  /** Simulation steps advanced per rendered frame (simulation speed). */
  stepsPerFrame: number;
}

export interface Diagnostics {
  time: number;
  steps: number;
  bodies: number;
  kinetic: number;
  potential: number;
  energy: number;
  /** Relative energy drift since the last reset: (E − E₀) / |E₀|. */
  energyDrift: number;
  angularMomentum: number;
  treeNodes: number;
  stepMs: number;
}

export const defaultConfig: SimConfig = {
  G: 1,
  softening: 0.6,
  dt: 0.02,
  solver: "barnes-hut",
  theta: 0.6,
  integrator: "leapfrog",
  stepsPerFrame: 2,
};

const TRAIL_CAPACITY = 6000;

export class Simulation {
  bodies = new Bodies(1024);
  config: SimConfig = { ...defaultConfig };
  stepper: Stepper = createStepper(defaultConfig.integrator);
  tree = new QuadTree();
  trails = new Trails(TRAIL_CAPACITY, 260, 3);
  time = 0;
  steps = 0;
  presetId = presets[0]!.id;
  seed = 1;
  count = presets[0]!.count;
  private initialEnergy = NaN;
  private stepMs = 0;

  gravityParams(): GravityParams {
    const c = this.config;
    return { G: c.G, softening: c.softening, solver: c.solver, theta: c.theta };
  }

  settings(): ScenarioSettings {
    const c = this.config;
    return { G: c.G, softening: c.softening, dt: c.dt, solver: c.solver, theta: c.theta, integrator: c.integrator };
  }

  setIntegrator(kind: IntegratorKind): void {
    if (kind === this.config.integrator) return;
    this.config.integrator = kind;
    this.stepper = createStepper(kind);
  }

  loadPreset(id: string, opts: { count?: number; seed?: number } = {}): void {
    const preset = presetById(id) ?? presets[0]!;
    this.presetId = preset.id;
    this.count = opts.count ?? preset.count;
    this.seed = opts.seed ?? this.seed;
    this.config.softening = preset.softening;
    const b = new Bodies(Math.max(16, this.count + 16));
    preset.build(b, { count: this.count, seed: this.seed, G: this.config.G, softening: this.config.softening });
    this.bodies = b;
    this.afterReset();
  }

  loadBodies(b: Bodies, settings?: Partial<ScenarioSettings>): void {
    this.bodies = b;
    if (settings) {
      Object.assign(this.config, settings);
      this.stepper = createStepper(this.config.integrator);
    }
    this.presetId = "custom";
    this.afterReset();
  }

  private afterReset(): void {
    this.time = 0;
    this.steps = 0;
    this.stepper.invalidate();
    this.trails.clear();
    computeAccelerations(this.bodies, this.gravityParams(), this.tree);
    this.trails.record(this.bodies.count, this.bodies.x, this.bodies.y);
    this.resetEnergyBaseline();
  }

  resetEnergyBaseline(): void {
    this.initialEnergy = totalEnergy(this.bodies, this.config.G, this.config.softening).total;
  }

  step(n = 1): void {
    const t0 = performance.now();
    for (let k = 0; k < n; k++) {
      this.stepper.step(this.bodies, this.config.dt, this.gravityParams());
      this.time += this.config.dt;
      this.steps++;
      this.trails.maybeRecord(this.bodies.count, this.bodies.x, this.bodies.y);
    }
    const ms = performance.now() - t0;
    this.stepMs = this.stepMs * 0.9 + (ms / Math.max(1, n)) * 0.1;
  }

  /** Call after directly editing positions, velocities, or the set of bodies. */
  bodiesChanged(): void {
    this.stepper.invalidate();
  }

  diagnostics(): Diagnostics {
    const e = totalEnergy(this.bodies, this.config.G, this.config.softening);
    const drift =
      Number.isFinite(this.initialEnergy) && this.initialEnergy !== 0
        ? (e.total - this.initialEnergy) / Math.abs(this.initialEnergy)
        : 0;
    return {
      time: this.time,
      steps: this.steps,
      bodies: this.bodies.count,
      kinetic: e.kinetic,
      potential: e.potential,
      energy: e.total,
      energyDrift: drift,
      angularMomentum: angularMomentum(this.bodies),
      treeNodes: this.config.solver === "barnes-hut" ? this.tree.nodeCount : 0,
      stepMs: this.stepMs,
    };
  }
}
