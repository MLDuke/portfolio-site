// k-nearest: each node connects to its k closest neighbours. A pair scores 1
// when either node is among the other's k, or with `mutual` only when both
// are, and 0 otherwise. The "either" is what keeps the score symmetric, and it
// means a node can end up with more than k connectors.
//
// prepare() finds every node's k nearest once, by brute force: O(n² k), fine
// for the node counts Diagen draws. Ties go to the lower entity id.

import { Node, Position } from "../components.ts";
import type { Entity, World } from "../ecs.ts";
import type { ConnectionRule } from "../pipeline.ts";

export type KNearestParams = { k: number; mutual: boolean };

export const kNearest: ConnectionRule<KNearestParams> = {
  id: "k-nearest",
  label: "k-nearest",
  defaults: { k: 3, mutual: false },
  needs: [Position],
  prepare(world, { k, mutual }) {
    const nearest = nearestSets(world, Math.max(0, Math.round(k)));
    const isNear = (a: Entity, b: Entity) => nearest.get(a)?.has(b) ?? false;
    return mutual
      ? (a, b) => (isNear(a, b) && isNear(b, a) ? 1 : 0)
      : (a, b) => (isNear(a, b) || isNear(b, a) ? 1 : 0);
  },
};

/** Every positioned node's k nearest other nodes. */
function nearestSets(world: World, k: number): Map<Entity, Set<Entity>> {
  const nodes = world.query(Node, Position);
  const at = nodes.map((n) => world.get(n, Position)!);
  const sets = new Map<Entity, Set<Entity>>();

  for (let i = 0; i < nodes.length; i++) {
    if (k === 0) {
      sets.set(nodes[i], new Set());
      continue;
    }
    // The best k so far, nearest first, kept sorted by insertion.
    const best: { j: number; d: number }[] = [];
    for (let j = 0; j < nodes.length; j++) {
      if (j === i) continue;
      const d = (at[i].x - at[j].x) ** 2 + (at[i].y - at[j].y) ** 2;
      if (best.length === k && d >= best[k - 1].d) continue;
      let slot = best.length;
      while (slot > 0 && best[slot - 1].d > d) slot--;
      best.splice(slot, 0, { j, d });
      if (best.length > k) best.pop();
    }
    sets.set(nodes[i], new Set(best.map(({ j }) => nodes[j])));
  }
  return sets;
}
