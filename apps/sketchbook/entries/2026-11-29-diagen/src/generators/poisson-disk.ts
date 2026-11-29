// Poisson disk: random points that never come closer than `minDistance`,
// filling the bounds. The sampler (Bridson's algorithm) is in points.ts.

import { Node, Position } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";
import { points } from "./points.ts";

export type PoissonDiskParams = { minDistance: number };

export const poissonDisk: NodeGenerator<PoissonDiskParams> = {
  id: "poisson-disk",
  label: "Poisson disk",
  defaults: { minDistance: 40 },
  run(world, params, { rng, bounds }) {
    for (const p of points("poisson", params, bounds, rng)) {
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, p);
    }
  },
};
