// Random scatter: `count` points, uniform over the bounds.

import { Node, Position } from "../components.ts";
import type { NodeGenerator } from "../pipeline.ts";

export type ScatterParams = { count: number };

export const scatter: NodeGenerator<ScatterParams> = {
  id: "scatter",
  label: "Random scatter",
  defaults: { count: 150 },
  run(world, { count }, { rng, bounds }) {
    for (let i = 0; i < count; i++) {
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, { x: rng() * bounds.width, y: rng() * bounds.height });
    }
  },
};
