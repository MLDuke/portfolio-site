// The tick system registry. step() looks systems up here by slot id.

import type { TickSystem } from "../pipeline.ts";
import { force } from "./force.ts";
import { rewire } from "./rewire.ts";

export const systems: Record<string, TickSystem<Record<string, unknown>>> = {
  [force.id]: force,
  [rewire.id]: rewire,
};
