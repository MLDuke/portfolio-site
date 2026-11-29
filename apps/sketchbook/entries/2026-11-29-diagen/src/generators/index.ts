// The generator registry. A generator added here shows up in the dials and is
// covered by the contract tests in generators.test.ts with no new test code.

import type { NodeGenerator } from "../pipeline.ts";
import { jitteredGrid } from "./jittered-grid.ts";
import { poissonDisk } from "./poisson-disk.ts";
import { scatter } from "./scatter.ts";

export const generators: Record<string, NodeGenerator<Record<string, unknown>>> = {
  [scatter.id]: scatter,
  [poissonDisk.id]: poissonDisk,
  [jitteredGrid.id]: jitteredGrid,
};
