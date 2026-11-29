// Colour similarity: nodes whose colours look alike connect. Distance is ΔE OK
// (colour.ts). A pair scores 1 up to `threshold`, then ramps linearly down to 0
// over `softness`; with softness 0 the edge is hard.
//
// maxDistance, when above 0, also stops a pair connecting across more than that
// many pixels, so two matching colours on opposite sides of an image don't.

import { Colour, Position } from "../components.ts";
import type { Entity } from "../ecs.ts";
import { oklabDistance, rgbToOklab } from "../colour.ts";
import type { Oklab } from "../colour.ts";
import type { ConnectionRule } from "../pipeline.ts";

export type ColourSimilarityParams = { threshold: number; softness: number; maxDistance: number };

export const colourSimilarity: ConnectionRule<ColourSimilarityParams> = {
  id: "colour-similarity",
  label: "Colour similarity",
  defaults: { threshold: 0.08, softness: 0.04, maxDistance: 0 },
  needs: [Colour, Position],
  prepare(world, { threshold, softness, maxDistance }) {
    const lab = new Map<Entity, Oklab>();
    for (const n of world.query(Colour)) lab.set(n, rgbToOklab(world.get(n, Colour)!));

    const edge = Math.max(0, threshold);
    const ramp = Math.max(0, softness);
    const far = maxDistance > 0 ? maxDistance : Infinity;

    return (a, b) => {
      if (far !== Infinity) {
        const pa = world.get(a, Position)!;
        const pb = world.get(b, Position)!;
        if (Math.hypot(pa.x - pb.x, pa.y - pb.y) > far) return 0;
      }
      const d = oklabDistance(lab.get(a)!, lab.get(b)!);
      if (d <= edge) return 1;
      if (ramp === 0 || d >= edge + ramp) return 0;
      return 1 - (d - edge) / ramp;
    };
  },
};
