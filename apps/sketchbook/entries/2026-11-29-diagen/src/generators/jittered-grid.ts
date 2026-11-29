// Jittered grid: `cols` × `rows` points, one at the centre of each cell, each
// nudged by up to `jitter` of half a cell in x and y. At jitter 0 it's a
// regular grid; at 1 a point can reach its cell's edge but never leave it, so
// every point stays in bounds. The placement is in points.ts.

import { Node, Position } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";
import { points } from "./points.ts";

export type JitteredGridParams = { cols: number; rows: number; jitter: number };

export const jitteredGrid: NodeGenerator<JitteredGridParams> = {
  id: "jittered-grid",
  label: "Jittered grid",
  defaults: { cols: 12, rows: 8, jitter: 0.3 },
  run(world, params, { rng, bounds }) {
    for (const p of points("grid", params, bounds, rng)) {
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, p);
    }
  },
};
