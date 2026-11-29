// Point placement, shared by the generators: random scatter, Poisson disk and
// jittered grid, each as plain points in [0, width] × [0, height]. Scatter,
// Poisson disk and jittered grid turn them straight into nodes; image pixels
// lays them over the image first.

import type { Vec2 } from "../components.ts";
import type { Bounds } from "../pipeline.ts";
import type { Rng } from "../rng.ts";

export type Layout = "random" | "poisson" | "grid";

export const LAYOUTS: readonly Layout[] = ["random", "poisson", "grid"];

export interface LayoutParams {
  random: { count: number };
  poisson: { minDistance: number };
  grid: { cols: number; rows: number; jitter: number };
}

export function points<L extends Layout>(layout: L, params: LayoutParams[L], bounds: Bounds, rng: Rng): Vec2[] {
  switch (layout) {
    case "random":
      return random(params as LayoutParams["random"], bounds, rng);
    case "poisson":
      return poisson(params as LayoutParams["poisson"], bounds, rng);
    case "grid":
      return grid(params as LayoutParams["grid"], bounds, rng);
  }
  throw new Error(`points: no layout "${layout}"`);
}

/** `count` points, uniform over the bounds. */
function random({ count }: LayoutParams["random"], { width, height }: Bounds, rng: Rng): Vec2[] {
  const out: Vec2[] = [];
  for (let i = 0; i < count; i++) out.push({ x: rng() * width, y: rng() * height });
  return out;
}

const K = 30;
// A floor on r, so a bad param can't fill the stage with millions of points.
const R_MIN = 2;

/**
 * Random points that never come closer than `minDistance`, filling the bounds.
 * Bridson's algorithm: a background grid of cells r/√2 wide holds at most one
 * point each, so a candidate is checked against only the 5 × 5 cells around
 * it; each active point gets k = 30 tries in the annulus [r, 2r] before it's
 * retired.
 */
function poisson({ minDistance }: LayoutParams["poisson"], { width, height }: Bounds, rng: Rng): Vec2[] {
  if (!(width > 0 && height > 0)) return [];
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
  return points;
}

/**
 * `cols` × `rows` points, one at the centre of each cell, each nudged by up to
 * `jitter` of half a cell in x and y. At jitter 0 it's a regular grid; at 1 a
 * point can reach its cell's edge but never leave it, so every point stays in
 * bounds. Row by row, left to right.
 */
function grid(params: LayoutParams["grid"], { width, height }: Bounds, rng: Rng): Vec2[] {
  const cols = Math.max(0, Math.round(params.cols));
  const rows = Math.max(0, Math.round(params.rows));
  const jitter = Math.min(1, Math.max(0, params.jitter));
  const cw = width / cols;
  const ch = height / rows;
  const out: Vec2[] = [];
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      // Both draws happen whatever the jitter, so changing it never shifts
      // which numbers later points see.
      const jx = (rng() * 2 - 1) * jitter * 0.5;
      const jy = (rng() * 2 - 1) * jitter * 0.5;
      out.push({ x: (col + 0.5 + jx) * cw, y: (row + 0.5 + jy) * ch });
    }
  }
  return out;
}

/**
 * Layout params that give about `count` points in the bounds. Random gives
 * exactly `count`; grid picks cols and rows to suit the bounds' shape, with no
 * jitter; Poisson picks the spacing a filled disk set has at that density, so
 * its count is near `count` rather than equal to it.
 */
export function paramsFor<L extends Layout>(layout: L, count: number, { width, height }: Bounds): LayoutParams[L] {
  const n = Math.max(0, Math.round(count));
  switch (layout) {
    case "random":
      return { count: n } as LayoutParams[L];
    case "poisson":
      return { minDistance: Math.sqrt((POISSON_DENSITY * width * height) / Math.max(1, n)) } as LayoutParams[L];
    case "grid": {
      const cols = n === 0 ? 0 : Math.max(1, Math.round(Math.sqrt((n * width) / Math.max(1e-9, height))));
      const rows = n === 0 ? 0 : Math.max(1, Math.round(n / cols));
      return { cols, rows, jitter: 0 } as LayoutParams[L];
    }
  }
  throw new Error(`paramsFor: no layout "${layout}"`);
}

/**
 * Points per r² of area in a filled Poisson disk set, so r = √(D · area / n).
 * Measured from this file's sampler: between 0.63 and 0.70 for 20 to 2,000
 * points.
 */
const POISSON_DENSITY = 0.65;
