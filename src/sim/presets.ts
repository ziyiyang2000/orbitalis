import { Bodies } from "./bodies";
import { Rng, hashSeed } from "./rng";

export interface PresetOptions {
  /** Approximate number of light bodies (stars / particles). */
  count: number;
  seed: number;
  G: number;
  softening: number;
}

export interface PresetInfo {
  id: string;
  name: string;
  nameZh: string;
  description: string;
  descriptionZh: string;
  /** Suggested view half-width in world units. */
  view: number;
  /** Suggested softening for this scenario. */
  softening: number;
  /** Default body count. */
  count: number;
  build(b: Bodies, o: PresetOptions): void;
}

/** Rotate a 2D vector counter-clockwise by `angle` radians. */

interface DiskSpec {
  cx: number;
  cy: number;
  vx: number;
  vy: number;
  centralMass: number;
  stars: number;
  starMass: number;
  radius: number;
  /** Exponential scale length of the disk. */
  scale: number;
  /** Vertical thickness of the disk (fraction of radius), gives a slightly flattened look. */
  thickness: number;
  spin: 1 | -1;
  hueCore: number;
  hueEdge: number;
}

/**
 * Speed of a circular orbit of radius r around mass M with Plummer softening ε:
 * equating v²/r to G M r / (r² + ε²)^{3/2} gives v = sqrt(G M) · r / (r² + ε²)^{3/4}.
 */
export function circularSpeed(GM: number, r: number, softening: number): number {
  return (Math.sqrt(GM) * r) / Math.pow(r * r + softening * softening, 0.75);
}

/**
 * Exponential disk of light stars around a heavy central body.
 * Each star is put on a circular orbit using the mass enclosed inside its radius
 * (central mass + stars inside), which keeps the disk close to equilibrium at the start.
 */
function addDisk(b: Bodies, rng: Rng, d: DiskSpec, G: number, softening: number): void {
  b.add({ x: d.cx, y: d.cy, vx: d.vx, vy: d.vy, mass: d.centralMass, radius: 2.2, hue: d.hueCore, light: 0.95 });
  const radii: number[] = [];
  const angles: number[] = [];
  for (let i = 0; i < d.stars; i++) {
    // Inverse-CDF sampling of an exponential disk, truncated at `radius`.
    let r = -d.scale * Math.log(1 - rng.next() * (1 - Math.exp(-d.radius / d.scale)));
    r = Math.max(r, d.scale * 0.15);
    radii.push(r);
    angles.push(rng.next() * Math.PI * 2);
  }
  const order = radii.map((_, i) => i).sort((p, q) => radii[p]! - radii[q]!);
  const enclosed = new Float64Array(d.stars);
  let inside = d.centralMass;
  for (const idx of order) {
    enclosed[idx] = inside + d.starMass / 2;
    inside += d.starMass;
  }
  for (let i = 0; i < d.stars; i++) {
    const r = radii[i]!;
    const a = angles[i]!;
    const px = r * Math.cos(a);
    let py = r * Math.sin(a);
    const v = circularSpeed(G * enclosed[i]!, r, softening);
    const ux = -Math.sin(a) * v * d.spin;
    const uy = Math.cos(a) * v * d.spin;
    py += rng.gaussian(0, d.thickness * d.radius);
    const t = Math.min(1, r / d.radius);
    const hue = d.hueCore + (d.hueEdge - d.hueCore) * t + rng.range(-8, 8);
    b.add({
      x: d.cx + px,
      y: d.cy + py,
      vx: d.vx + ux,
      vy: d.vy + uy,
      mass: d.starMass,
      radius: rng.range(0.35, 0.8) * (1.3 - 0.5 * t),
      hue,
      light: rng.range(0.55, 0.85),
    });
  }
}

export const presets: PresetInfo[] = [
  {
    id: "collision",
    name: "Galaxy collision",
    nameZh: "星系碰撞",
    description: "Two disk galaxies on a grazing, off-centre approach. Tidal forces pull out long tails and bridges.",
    descriptionZh: "两个盘状星系擦肩而过，潮汐力会拉出长长的潮汐尾和星桥。",
    view: 90,
    softening: 0.6,
    count: 3000,
    build(b, o) {
      const rng = new Rng(o.seed);
      const half = Math.floor(o.count / 2);
      const starMass = 0.02;
      addDisk(
        b,
        rng,
        {
          cx: -48,
          cy: -16,
          vx: 0.95,
          vy: 0.0,
          centralMass: 60,
          stars: half,
          starMass,
          radius: 26,
          scale: 7,
          thickness: 0.02,
          spin: 1,
          hueCore: 42,
          hueEdge: 24,
        },
        o.G,
        o.softening,
      );
      addDisk(
        b,
        rng,
        {
          cx: 46,
          cy: 16,
          vx: -0.95,
          vy: 0.0,
          centralMass: 45,
          stars: o.count - half,
          starMass,
          radius: 21,
          scale: 6,
          thickness: 0.02,
          spin: -1,
          hueCore: 190,
          hueEdge: 262,
        },
        o.G,
        o.softening,
      );
      b.zeroMomentum();
    },
  },
  {
    id: "galaxy",
    name: "Spiral galaxy",
    nameZh: "螺旋星系",
    description: "A single rotating disk with an exponential density profile around a massive core.",
    descriptionZh: "围绕大质量核心旋转的单个盘状星系，恒星密度呈指数分布。",
    view: 45,
    softening: 0.5,
    count: 4000,
    build(b, o) {
      const rng = new Rng(o.seed);
      addDisk(
        b,
        rng,
        {
          cx: 0,
          cy: 0,
          vx: 0,
          vy: 0,
          centralMass: 30,
          stars: o.count,
          starMass: 0.035,
          radius: 34,
          scale: 9,
          thickness: 0.02,
          spin: 1,
          hueCore: 44,
          hueEdge: 20,
        },
        o.G,
        o.softening,
      );
    },
  },
  {
    id: "solar",
    name: "Star system",
    nameZh: "恒星系统",
    description: "A heavy star with eight planets on nearly circular orbits, plus a swarm of small asteroids.",
    descriptionZh: "一颗大质量恒星，八颗行星沿近圆轨道运行，外围还有一圈小行星带。",
    view: 70,
    softening: 0.01,
    count: 600,
    build(b, o) {
      const rng = new Rng(o.seed);
      const M = 1000;
      b.add({ x: 0, y: 0, mass: M, radius: 4, hue: 45, light: 0.95 });
      const planets = [
        { r: 8, m: 0.4, hue: 30 },
        { r: 12, m: 0.9, hue: 50 },
        { r: 17, m: 1.0, hue: 200 },
        { r: 23, m: 0.6, hue: 15 },
        { r: 36, m: 6, hue: 35 },
        { r: 46, m: 4, hue: 48 },
        { r: 55, m: 2, hue: 185 },
        { r: 63, m: 2, hue: 225 },
      ];
      for (const p of planets) {
        const a = rng.next() * Math.PI * 2;
        const v = Math.sqrt((o.G * M) / p.r);
        b.add({
          x: p.r * Math.cos(a),
          y: p.r * Math.sin(a),
          vx: -v * Math.sin(a),
          vy: v * Math.cos(a),
          mass: p.m,
          radius: 0.8 + Math.cbrt(p.m) * 0.7,
          hue: p.hue,
          light: 0.75,
        });
      }
      for (let i = 0; i < o.count; i++) {
        const r = rng.range(27, 32);
        const a = rng.next() * Math.PI * 2;
        const v = Math.sqrt((o.G * M) / r) * rng.range(0.97, 1.03);
        b.add({
          x: r * Math.cos(a),
          y: r * Math.sin(a),
          vx: -v * Math.sin(a),
          vy: v * Math.cos(a),
          mass: 0.0005,
          radius: 0.3,
          hue: 30,
          light: 0.6,
        });
      }
      b.zeroMomentum();
    },
  },
  {
    id: "figure8",
    name: "Figure-eight orbit",
    nameZh: "8 字形三体轨道",
    description:
      "Three equal masses chasing each other along a single figure-eight curve (Chenciner & Montgomery, 2000).",
    descriptionZh: "三个等质量天体沿同一条 8 字形曲线互相追逐（Chenciner 与 Montgomery，2000）。",
    view: 2.2,
    softening: 0,
    count: 3,
    build(b) {
      const x1 = 0.97000436;
      const y1 = -0.24308753;
      const vx3 = -0.93240737;
      const vy3 = -0.86473146;
      const common = { mass: 1, radius: 0.06, light: 0.9 };
      b.add({ ...common, x: x1, y: y1, vx: -vx3 / 2, vy: -vy3 / 2, hue: 190 });
      b.add({ ...common, x: -x1, y: -y1, vx: -vx3 / 2, vy: -vy3 / 2, hue: 320 });
      b.add({ ...common, x: 0, y: 0, vx: vx3, vy: vy3, hue: 45 });
    },
  },
  {
    id: "cluster",
    name: "Star cluster collapse",
    nameZh: "星团坍缩",
    description: "A cold, uniform ball of stars falls in on itself, then relaxes through close encounters.",
    descriptionZh: "一团初速度为零的均匀星体在自身引力下坍缩，随后通过近距离相互作用逐渐弛豫。",
    view: 30,
    softening: 0.3,
    count: 1500,
    build(b, o) {
      const rng = new Rng(o.seed);
      for (let i = 0; i < o.count; i++) {
        const [x, y] = rng.disk();
        b.add({
          x: x * 24,
          y: y * 24,
          mass: 40 / o.count + rng.range(0, 40 / o.count),
          radius: rng.range(0.4, 0.9),
          hue: rng.range(190, 260),
          light: rng.range(0.6, 0.9),
        });
      }
    },
  },
  {
    id: "binary",
    name: "Binary stars & disk",
    nameZh: "双星与环双星盘",
    description: "Two stars orbit their common centre of mass inside a disk of particles on circumbinary orbits.",
    descriptionZh: "两颗恒星绕共同质心旋转，外围是一圈围绕双星运行的粒子盘。",
    view: 50,
    softening: 0.3,
    count: 2000,
    build(b, o) {
      const rng = new Rng(o.seed);
      const m1 = 50;
      const m2 = 35;
      const sep = 10;
      const M = m1 + m2;
      const r1 = (sep * m2) / M;
      const r2 = (sep * m1) / M;
      const omega = Math.sqrt((o.G * M) / (sep * sep * sep));
      b.add({ x: -r1, y: 0, vy: -omega * r1, mass: m1, radius: 2.4, hue: 40, light: 0.95 });
      b.add({ x: r2, y: 0, vy: omega * r2, mass: m2, radius: 2.0, hue: 15, light: 0.95 });
      for (let i = 0; i < o.count; i++) {
        const r = rng.range(sep * 1.9, sep * 4.5);
        const a = rng.next() * Math.PI * 2;
        const v = Math.sqrt((o.G * M) / r);
        b.add({
          x: r * Math.cos(a),
          y: r * Math.sin(a),
          vx: -v * Math.sin(a),
          vy: v * Math.cos(a),
          mass: 0.002,
          radius: rng.range(0.3, 0.6),
          hue: rng.range(180, 280),
          light: rng.range(0.55, 0.8),
        });
      }
      b.zeroMomentum();
    },
  },
  {
    id: "random",
    name: "Random cloud",
    nameZh: "随机星云",
    description: "Bodies scattered in a disk with random velocities; clumps form and slingshot each other away.",
    descriptionZh: "随机分布、带随机速度的天体，会逐渐聚成团块并互相弹射。",
    view: 40,
    softening: 0.4,
    count: 1200,
    build(b, o) {
      const rng = new Rng(o.seed);
      for (let i = 0; i < o.count; i++) {
        const [x, y] = rng.disk();
        b.add({
          x: x * 30,
          y: y * 30,
          vx: rng.gaussian(0, 0.25),
          vy: rng.gaussian(0, 0.25),
          mass: rng.range(0.01, 0.06),
          radius: rng.range(0.35, 0.8),
          hue: rng.range(0, 360),
          light: rng.range(0.55, 0.85),
        });
      }
      b.zeroMomentum();
    },
  },
];

export function presetById(id: string): PresetInfo | undefined {
  return presets.find((p) => p.id === id);
}

export function seedFromText(text: string): number {
  const n = Number(text);
  if (text.trim() !== "" && Number.isFinite(n)) return n >>> 0;
  return hashSeed(text);
}
