/** Scrolling history chart of kinetic, potential and total energy. */
export class EnergyChart {
  private k: number[] = [];
  private u: number[] = [];
  private e: number[] = [];
  private ctx: CanvasRenderingContext2D;

  constructor(
    private canvas: HTMLCanvasElement,
    private maxPoints = 240,
  ) {
    this.ctx = canvas.getContext("2d")!;
  }

  clear(): void {
    this.k = [];
    this.u = [];
    this.e = [];
  }

  push(kinetic: number, potential: number, total: number): void {
    this.k.push(kinetic);
    this.u.push(potential);
    this.e.push(total);
    if (this.k.length > this.maxPoints) {
      this.k.shift();
      this.u.shift();
      this.e.shift();
    }
  }

  draw(): void {
    const c = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = c.clientWidth || 260;
    const h = c.clientHeight || 70;
    if (c.width !== Math.round(w * dpr) || c.height !== Math.round(h * dpr)) {
      c.width = Math.round(w * dpr);
      c.height = Math.round(h * dpr);
    }
    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    if (this.k.length < 2) return;
    let min = Infinity;
    let max = -Infinity;
    for (const arr of [this.k, this.u, this.e]) {
      for (const v of arr) {
        if (v < min) min = v;
        if (v > max) max = v;
      }
    }
    const pad = (max - min) * 0.1 || 1;
    min -= pad;
    max += pad;

    const offset = this.maxPoints - this.k.length;
    const Y = (v: number) => h - ((v - min) / (max - min)) * h;
    const line = (arr: number[], color: string, width: number) => {
      ctx.strokeStyle = color;
      ctx.lineWidth = width;
      ctx.beginPath();
      arr.forEach((v, i) => {
        const x = ((i + offset) / (this.maxPoints - 1)) * w;
        if (i === 0) ctx.moveTo(x, Y(v));
        else ctx.lineTo(x, Y(v));
      });
      ctx.stroke();
    };

    // zero line
    if (min < 0 && max > 0) {
      ctx.strokeStyle = "rgba(255,255,255,0.08)";
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(0, Y(0));
      ctx.lineTo(w, Y(0));
      ctx.stroke();
    }
    line(this.k, "#7fd4ff", 1.2);
    line(this.u, "#ff8f6b", 1.2);
    line(this.e, "#ffe08a", 1.8);
  }
}
