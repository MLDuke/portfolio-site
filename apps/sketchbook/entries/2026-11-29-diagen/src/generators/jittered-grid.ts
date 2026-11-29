// Jittered grid: `cols` × `rows` points, one at the centre of each cell, each
// nudged by up to `jitter` of half a cell in x and y. At jitter 0 it's a
// regular grid; at 1 a point can reach its cell's edge but never leave it, so
// every point stays in bounds.

import { Node, Position } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";

export type JitteredGridParams = { cols: number; rows: number; jitter: number };

export const jitteredGrid: NodeGenerator<JitteredGridParams> = {
  id: "jittered-grid",
  label: "Jittered grid",
  defaults: { cols: 12, rows: 8, jitter: 0.3 },
  run(world, params, { rng, bounds }) {
    const cols = Math.max(0, Math.round(params.cols));
    const rows = Math.max(0, Math.round(params.rows));
    const jitter = Math.min(1, Math.max(0, params.jitter));
    const cw = bounds.width / cols;
    const ch = bounds.height / rows;
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        // Both draws happen whatever the jitter, so changing it never shifts
        // which numbers later points see.
        const jx = (rng() * 2 - 1) * jitter * 0.5;
        const jy = (rng() * 2 - 1) * jitter * 0.5;
        const n = world.spawn();
        world.add(n, Node);
        world.add(n, Position, { x: (col + 0.5 + jx) * cw, y: (row + 0.5 + jy) * ch });
      }
    }
  },
};
