// The rule registry, and the one place rule slots turn into a single scorer.
// A rule added here shows up in the dials and is covered by the contract tests
// in rules.test.ts with no new test code.

import type { World } from "../ecs.ts";
import type { ConnectionRule, Scorer, Slot } from "../pipeline.ts";
import { randomChance } from "./random-chance.ts";

export const rules: Record<string, ConnectionRule<Record<string, unknown>>> = {
  [randomChance.id]: randomChance,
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
 * Every slot's scorer combined into one: the chance that at least one rule
 * connects the pair, 1 − Π(1 − pᵢ). One slot gives exactly that rule's score;
 * none gives 0.
 */
export function combinedScorer(world: World, slots: Slot[]): Scorer {
  const scorers = slots.map((slot) => {
    const rule = rules[slot.id];
    if (!rule) throw new Error(`combinedScorer: no rule "${slot.id}"`);
    return prepareRule(world, rule, slot.params);
  });
  if (scorers.length === 0) return () => 0;
  if (scorers.length === 1) return scorers[0];
  return (a, b) => {
    let miss = 1;
    for (const s of scorers) miss *= 1 - s(a, b);
    return 1 - miss;
  };
}
