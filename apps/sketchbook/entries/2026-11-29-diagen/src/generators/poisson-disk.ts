// Poisson disk: random points that never come closer than `minDistance`,
// filling the bounds. Bridson's algorithm: a background grid of cells
// r/√2 wide holds at most one point each, so a candidate is checked against
// only the 5 × 5 cells around it; each active point gets k = 30 tries in the
// annulus [r, 2r] before it's retired.

import { Node, Position } from "../components.ts";
import type { Vec2 } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";

export type PoissonDiskParams = { minDistance: number };

const K = 30;
// A floor on r, so a bad param can't fill the stage with millions of points.
const R_MIN = 2;

export const poissonDisk: NodeGenerator<PoissonDiskParams> = {
  id: "poisson-disk",
  label: "Poisson disk",
  defaults: { minDistance: 40 },
  run(world, { minDistance }, { rng, bounds }) {
    const { width, height } = bounds;
    if (!(width > 0 && height > 0)) return;
    const r = Math.max(R_MIN, minDistance);
    const r2 = r * r;
    const cell = r / Math.SQRT2;
    const cols = Math.ceil(width / cell);
    const rows = Math.ceil(height / cell);
    // Index into `points` + 1, so 0 means empty.
    const grid = new Int32Array(cols * rows);
    const points: Vec2[] = [];
    const active: number[] = [];

    const cellOf = (v: number) => Math.floor(v / cell);
    const place = (p: Vec2) => {
      points.push(p);
      grid[cellOf(p.y) * cols + cellOf(p.x)] = points.length;
      active.push(points.length - 1);
    };
    const fits = (p: Vec2) => {
      const cx = cellOf(p.x);
      const cy = cellOf(p.y);
      for (let y = Math.max(0, cy - 2); y <= Math.min(rows - 1, cy + 2); y++) {
        for (let x = Math.max(0, cx - 2); x <= Math.min(cols - 1, cx + 2); x++) {
          const i = grid[y * cols + x];
          if (i === 0) continue;
          const q = points[i - 1];
          const dx = q.x - p.x;
          const dy = q.y - p.y;
          if (dx * dx + dy * dy < r2) return false;
        }
      }
      return true;
    };

    place({ x: rng() * width, y: rng() * height });
    while (active.length > 0) {
      const slot = Math.floor(rng() * active.length);
      const from = points[active[slot]];
      let placed = false;
      for (let t = 0; t < K; t++) {
        const angle = rng() * 2 * Math.PI;
        const dist = r * (1 + rng());
        const p = { x: from.x + Math.cos(angle) * dist, y: from.y + Math.sin(angle) * dist };
        if (p.x < 0 || p.x >= width || p.y < 0 || p.y >= height || !fits(p)) continue;
        place(p);
        placed = true;
        break;
      }
      if (!placed) {
        // Swap-remove: order doesn't matter, only that it's the same every run.
        active[slot] = active[active.length - 1];
        active.pop();
      }
    }

    for (const p of points) {
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, p);
    }
  },
};
