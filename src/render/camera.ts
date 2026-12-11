/** 2D camera mapping world coordinates to canvas pixels (y axis points up in world space). */
export class Camera {
  x = 0;
  y = 0;
  /** Pixels per world unit. */
  zoom = 8;
  width = 1;
  height = 1;

  resize(width: number, height: number): void {
    this.width = width;
    this.height = height;
  }

  worldToScreenX(wx: number): number {
    return (wx - this.x) * this.zoom + this.width / 2;
  }

  worldToScreenY(wy: number): number {
    return this.height / 2 - (wy - this.y) * this.zoom;
  }

  screenToWorldX(sx: number): number {
    return (sx - this.width / 2) / this.zoom + this.x;
  }

  screenToWorldY(sy: number): number {
    return (this.height / 2 - sy) / this.zoom + this.y;
  }

  /** Zoom by `factor`, keeping the world point under screen position (sx, sy) fixed. */
  zoomAt(sx: number, sy: number, factor: number, minZoom = 0.05, maxZoom = 5000): void {
    const wx = this.screenToWorldX(sx);
    const wy = this.screenToWorldY(sy);
    this.zoom = Math.min(maxZoom, Math.max(minZoom, this.zoom * factor));
    this.x = wx - (sx - this.width / 2) / this.zoom;
    this.y = wy - (this.height / 2 - sy) / this.zoom;
  }

  /** Pan by a screen-space drag delta. */
  panBy(dxPx: number, dyPx: number): void {
    this.x -= dxPx / this.zoom;
    this.y += dyPx / this.zoom;
  }

  /** Fit a circle of radius `halfWidth` (world units) into the smaller viewport dimension. */
  fit(halfWidth: number, cx = 0, cy = 0): void {
    this.x = cx;
    this.y = cy;
    this.zoom = (Math.min(this.width, this.height) / 2 / Math.max(halfWidth, 1e-9)) * 0.95;
  }
}
