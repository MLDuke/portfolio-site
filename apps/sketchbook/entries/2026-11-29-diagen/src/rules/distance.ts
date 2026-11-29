// Distance falloff: near pairs are likely to connect, far ones aren't. The
// chance is p at distance 0, drops as (1 − d/maxDistance)^falloff, and is 0 from
// maxDistance on.

import { Position } from "../components.ts";
import type { ConnectionRule } from "../pipeline.ts";

export type DistanceParams = { p: number; maxDistance: number; falloff: number };

export const distance: ConnectionRule<DistanceParams> = {
  id: "distance",
  label: "Distance falloff",
  defaults: { p: 1, maxDistance: 120, falloff: 2 },
  needs: [Position],
  prepare(world, { p, maxDistance, falloff }) {
    const chance = Math.min(1, Math.max(0, p));
    const max = Math.max(0, maxDistance);
    const power = Math.max(0, falloff);
    return (a, b) => {
      const pa = world.get(a, Position)!;
      const pb = world.get(b, Position)!;
      const d = Math.hypot(pa.x - pb.x, pa.y - pb.y);
      if (d >= max) return 0;
      return chance * (1 - d / max) ** power;
    };
  },
};
