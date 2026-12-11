import type { Bodies } from "../sim/bodies";
import type { QuadTree } from "../sim/gravity";
import type { Trails } from "../sim/trails";
import type { Camera } from "./camera";

export interface RenderOptions {
  trails: boolean;
  glow: boolean;
  tree: boolean;
  velocityVectors: boolean;
  /** 0 = trails vanish immediately, 1 = longest trails. */
  trailLength: number;
  selected: number;
  /** Background fade colour. */
  background: string;
  /** Pending launch preview: from world point to world point. */
  launch: { x0: number; y0: number; x1: number; y1: number; mass: number } | null;
}

const SPRITE = 64;

/** Pre-rendered soft glow sprites, one per hue bucket, for cheap additive drawing. */
class GlowSprites {
  private cache = new Map<number, HTMLCanvasElement>();

  get(hue: number, light: number): HTMLCanvasElement {
    const hb = Math.round(hue / 6) * 6;
    const lb = Math.round(light * 10) / 10;
    const key = hb * 100 + Math.round(lb * 10);
    let c = this.cache.get(key);
    if (!c) {
      c = document.createElement("canvas");
      c.width = SPRITE;
      c.height = SPRITE;
      const g = c.getContext("2d")!;
      const r = SPRITE / 2;
      const grad = g.createRadialGradient(r, r, 0, r, r, r);
      grad.addColorStop(0, `hsla(${hb}, 100%, ${Math.min(98, lb * 100 + 25)}%, 1)`);
      grad.addColorStop(0.12, `hsla(${hb}, 100%, ${lb * 100}%, 0.9)`);
      grad.addColorStop(0.35, `hsla(${hb}, 95%, ${lb * 70}%, 0.28)`);
      grad.addColorStop(1, `hsla(${hb}, 90%, 50%, 0)`);
      g.fillStyle = grad;
      g.fillRect(0, 0, SPRITE, SPRITE);
      this.cache.set(key, c);
    }
    return c;
  }
}

export class Renderer {
  private sprites = new GlowSprites();
  private stars: { x: number; y: number; r: number; a: number }[] = [];

  constructor(private ctx: CanvasRenderingContext2D) {
    // Fixed background star field in screen space.
    let s = 12345;
    const rnd = () => {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      return s / 4294967296;
    };
    for (let i = 0; i < 420; i++) this.stars.push({ x: rnd(), y: rnd(), r: rnd() * 1.1 + 0.2, a: rnd() * 0.6 + 0.15 });
  }

  draw(bodies: Bodies, cam: Camera, trails: Trails, tree: QuadTree, o: RenderOptions, dpr: number): void {
    const ctx = this.ctx;
    const W = cam.width;
    const H = cam.height;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = o.background;
    ctx.fillRect(0, 0, W, H);

    // Background stars.
    ctx.fillStyle = "#cdd8ff";
    for (const st of this.stars) {
      ctx.globalAlpha = st.a;
      ctx.beginPath();
      ctx.arc(st.x * W, st.y * H, st.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    if (o.tree) this.drawTree(tree, cam);
    if (o.trails) this.drawTrails(bodies, cam, trails, o.trailLength);
    this.drawBodies(bodies, cam, o);
    if (o.velocityVectors) this.drawVelocities(bodies, cam);
    if (o.selected >= 0 && o.selected < bodies.count) this.drawSelection(bodies, cam, o.selected);
    if (o.launch) this.drawLaunch(cam, o.launch);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
  }

  private drawTree(tree: QuadTree, cam: Camera): void {
    const ctx = this.ctx;
    const sq = tree.nodeSquares();
    ctx.strokeStyle = "rgba(120, 170, 255, 0.16)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let k = 0; k < sq.length; k += 3) {
      const x = cam.worldToScreenX(sq[k]!);
      const y = cam.worldToScreenY(sq[k + 1]! + sq[k + 2]!);
      const s = sq[k + 2]! * cam.zoom;
      if (s < 2) continue;
      ctx.rect(x, y, s, s);
    }
    ctx.stroke();
  }

  private drawTrails(bodies: Bodies, cam: Camera, trails: Trails, trailLength: number): void {
    const ctx = this.ctx;
    const n = Math.min(bodies.count, trails.capacity);
    const maxK = Math.max(1, Math.floor((trails.samples - 1) * trailLength));
    if (maxK < 1) return;
    ctx.globalCompositeOperation = "lighter";
    ctx.lineCap = "round";
    const p: [number, number] = [0, 0];
    const segments = 6;
    // Draw in fading chunks: older chunks are more transparent.
    for (let seg = segments - 1; seg >= 0; seg--) {
      const k0 = Math.floor((maxK * seg) / segments);
      const k1 = Math.floor((maxK * (seg + 1)) / segments);
      if (k1 <= k0) continue;
      const fade = 1 - seg / segments;
      ctx.globalAlpha = 0.08 + 0.42 * fade * fade;
      // Group by hue bucket to reduce state changes.
      const buckets = new Map<number, number[]>();
      for (let i = 0; i < n; i++) {
        const hb = Math.round(bodies.hue[i]! / 15);
        let arr = buckets.get(hb);
        if (!arr) buckets.set(hb, (arr = []));
        arr.push(i);
      }
      for (const [hb, ids] of buckets) {
        ctx.strokeStyle = `hsl(${hb * 15}, 90%, 65%)`;
        ctx.lineWidth = 1;
        ctx.beginPath();
        for (const i of ids) {
          if (!trails.get(i, k0, p)) continue;
          ctx.moveTo(cam.worldToScreenX(p[0]), cam.worldToScreenY(p[1]));
          for (let k = k0 + 1; k <= k1; k++) {
            if (!trails.get(i, k, p)) break;
            ctx.lineTo(cam.worldToScreenX(p[0]), cam.worldToScreenY(p[1]));
          }
        }
        ctx.stroke();
      }
    }
    ctx.globalAlpha = 1;
  }

  private drawBodies(bodies: Bodies, cam: Camera, o: RenderOptions): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "lighter";
    const n = bodies.count;
    for (let i = 0; i < n; i++) {
      const sx = cam.worldToScreenX(bodies.x[i]!);
      const sy = cam.worldToScreenY(bodies.y[i]!);
      if (sx < -40 || sy < -40 || sx > cam.width + 40 || sy > cam.height + 40) continue;
      // Cap on-screen size so a heavy body does not flood the view when zoomed in.
      const base = Math.min(14, Math.max(1.1, bodies.radius[i]! * cam.zoom * 0.55));
      if (o.glow) {
        const size = base * (bodies.mass[i]! > 5 ? 6 : 4.2);
        const spr = this.sprites.get(bodies.hue[i]!, bodies.light[i]!);
        ctx.drawImage(spr, sx - size / 2, sy - size / 2, size, size);
      }
      ctx.fillStyle = `hsla(${bodies.hue[i]!}, 100%, ${Math.min(97, bodies.light[i]! * 100 + 20)}%, 0.95)`;
      ctx.beginPath();
      ctx.arc(sx, sy, Math.max(0.7, base * 0.55), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawVelocities(bodies: Bodies, cam: Camera): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "source-over";
    ctx.strokeStyle = "rgba(255, 255, 255, 0.35)";
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (let i = 0; i < bodies.count; i++) {
      const sx = cam.worldToScreenX(bodies.x[i]!);
      const sy = cam.worldToScreenY(bodies.y[i]!);
      ctx.moveTo(sx, sy);
      ctx.lineTo(sx + bodies.vx[i]! * 8, sy - bodies.vy[i]! * 8);
    }
    ctx.stroke();
  }

  private drawSelection(bodies: Bodies, cam: Camera, i: number): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "source-over";
    const sx = cam.worldToScreenX(bodies.x[i]!);
    const sy = cam.worldToScreenY(bodies.y[i]!);
    ctx.strokeStyle = "rgba(255, 255, 255, 0.85)";
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(sx, sy, 12, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ] as const) {
      ctx.moveTo(sx + dx * 8, sy + dy * 8);
      ctx.lineTo(sx + dx * 16, sy + dy * 16);
    }
    ctx.stroke();
  }

  private drawLaunch(cam: Camera, l: NonNullable<RenderOptions["launch"]>): void {
    const ctx = this.ctx;
    ctx.globalCompositeOperation = "source-over";
    const x0 = cam.worldToScreenX(l.x0);
    const y0 = cam.worldToScreenY(l.y0);
    const x1 = cam.worldToScreenX(l.x1);
    const y1 = cam.worldToScreenY(l.y1);
    ctx.strokeStyle = "rgba(120, 230, 255, 0.9)";
    ctx.fillStyle = "rgba(120, 230, 255, 0.9)";
    ctx.lineWidth = 1.5;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
    ctx.setLineDash([]);
    const ang = Math.atan2(y1 - y0, x1 - x0);
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x1 - 10 * Math.cos(ang - 0.4), y1 - 10 * Math.sin(ang - 0.4));
    ctx.lineTo(x1 - 10 * Math.cos(ang + 0.4), y1 - 10 * Math.sin(ang + 0.4));
    ctx.closePath();
    ctx.fill();
    const r = Math.min(16, Math.max(3, Math.cbrt(l.mass) * cam.zoom * 0.6));
    ctx.beginPath();
    ctx.arc(x0, y0, r, 0, Math.PI * 2);
    ctx.stroke();
  }
}
