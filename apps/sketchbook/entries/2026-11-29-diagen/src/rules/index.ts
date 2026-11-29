// The rule registry, and the one place rule slots turn into a single scorer.
// A rule added here shows up in the dials and is covered by the contract tests
// in rules.test.ts with no new test code.

import type { Entity, World } from "../ecs.ts";
import type { ConnectionRule, Scorer, Slot } from "../pipeline.ts";
import { colourSimilarity } from "./colour-similarity.ts";
import { distance } from "./distance.ts";
import { kNearest } from "./k-nearest.ts";
import { randomChance } from "./random-chance.ts";

export const rules: Record<string, ConnectionRule<Record<string, unknown>>> = {
  [randomChance.id]: randomChance,
  [distance.id]: distance,
  [kNearest.id]: kNearest,
  [colourSimilarity.id]: colourSimilarity,
};

/**
 * Prepares one rule with its defaults filled in, gated so that a node missing
 * anything in rule.needs scores 0.
 */
export function prepareRule(
  world: World,
  rule: ConnectionRule<Record<string, unknown>>,
  params: Record<string, unknown> = {},
): Scorer {
  const score = rule.prepare(world, { ...rule.defaults, ...params });
  if (rule.needs.length === 0) return score;
  const judged = (n: number) => rule.needs.every((c) => world.has(n, c));
  return (a, b) => (judged(a) && judged(b) ? score(a, b) : 0);
}

/**
 * Every enabled slot's scorer combined into one: the chance that at least one rule
 * connects the pair, 1 − Π(1 − pᵢ). One slot gives exactly that rule's score;
 * none gives 0.
 */
export function combinedScorer(world: World, slots: Slot[]): Scorer {
  return union(slotScorers(world, slots).map((s) => s.score));
}

/** One enabled rule slot, prepared. `slot` is its index in the config's list. */
export interface SlotScorer {
  slot: number;
  score: Scorer;
}

/**
 * Prepares every enabled slot, in order. A slot switched off is skipped but
 * keeps its number, so the slots after it keep theirs.
 */
export function slotScorers(world: World, slots: Slot[]): SlotScorer[] {
  const out: SlotScorer[] = [];
  slots.forEach((slot, i) => {
    if (slot.enabled === false) return;
    const rule = rules[slot.id];
    if (!rule) throw new Error(`slotScorers: no rule "${slot.id}"`);
    out.push({ slot: i, score: prepareRule(world, rule, slot.params) });
  });
  return out;
}

/** The chance that at least one scorer connects the pair: 1 − Π(1 − pᵢ). */
export function union(scorers: Scorer[]): Scorer {
  if (scorers.length === 0) return () => 0;
  if (scorers.length === 1) return scorers[0];
  return (a, b) => {
    let miss = 1;
    for (const s of scorers) miss *= 1 - s(a, b);
    return 1 - miss;
  };
}

/**
 * The number of the slot that gives a and b the highest score, for a
 * connector's Origin. Ties go to the lower slot; -1 if there are no slots.
 */
export function strongestSlot(slots: SlotScorer[], a: Entity, b: Entity): number {
  let best = -1;
  let bestScore = -Infinity;
  for (const { slot, score } of slots) {
    const s = score(a, b);
    if (s > bestScore) {
      best = slot;
      bestScore = s;
    }
  }
  return best;
}

/**
 * A pair's union score and its strongest slot together, from one call to each
 * slot's scorer, where union() then strongestSlot() would call each twice.
 * Rewiring uses it to keep its scoring to one pass per sampled pair.
 */
export function scoreSlots(slots: SlotScorer[], a: Entity, b: Entity): { score: number; strongest: number } {
  let miss = 1;
  let strongest = -1;
  let best = -Infinity;
  for (const { slot, score } of slots) {
    const s = score(a, b);
    miss *= 1 - s;
    if (s > best) {
      strongest = slot;
      best = s;
    }
  }
  // One slot gives exactly its own score, as union() does.
  return { score: slots.length === 1 ? best : 1 - miss, strongest };
}
