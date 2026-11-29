// Random chance: every pair connects with the same probability p.

import type { ConnectionRule } from "../pipeline.ts";

export type RandomChanceParams = { p: number };

export const randomChance: ConnectionRule<RandomChanceParams> = {
  id: "random-chance",
  label: "Random chance",
  defaults: { p: 0.02 },
  needs: [],
  prepare(_world, { p }) {
    const chance = Math.min(1, Math.max(0, p));
    return () => chance;
  },
};
