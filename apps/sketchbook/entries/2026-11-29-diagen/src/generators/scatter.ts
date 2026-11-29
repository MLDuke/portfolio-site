// Random scatter: `count` points, uniform over the bounds.

import { Node, Position } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";
import { points } from "./points.ts";

export type ScatterParams = { count: number };

export const scatter: NodeGenerator<ScatterParams> = {
  id: "scatter",
  label: "Random scatter",
  defaults: { count: 150 },
  run(world, params, { rng, bounds }) {
    for (const p of points("random", params, bounds, rng)) {
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, p);
    }
  },
};
