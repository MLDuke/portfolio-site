// The pipeline: build(config, ctx) runs generate, then connect, then style,
// and returns a fresh world. Each phase draws from its own forked stream, so a
// change to one phase never moves what another produced: a new p changes the
// connectors and leaves every node where it was.
//
// This file also holds the contracts every generator, rule and style meets.

import { Connector, Node, Origin } from "./components.ts";
import type { Component, Entity } from "./ecs.ts";
import { World } from "./ecs.ts";
import { generators } from "./generators/index.ts";
import { connect } from "./graph.ts";
import type { Rng } from "./rng.ts";
import { fork } from "./rng.ts";
import { slotScorers, strongestSlot, union } from "./rules/index.ts";
import { styles } from "./styles.ts";

export interface Bounds {
  width: number;
  height: number;
}

export interface Ctx {
  rng: Rng;
  /** Nodes go in [0, width] × [0, height]. */
  bounds: Bounds;
}

/** Places nodes. Writes data components only, never look components. */
export interface NodeGenerator<P> {
  id: string;
  label: string;
  defaults: P;
  run(world: World, params: P, ctx: Ctx): void;
}

/** A pair's score: the chance, in [0, 1], that a and b connect. Symmetric. */
export type Scorer = (a: Entity, b: Entity) => number;

/**
 * Scores pairs of nodes; it never creates connectors itself. prepare() does
 * any per-world work once (neighbour sets, colour conversions) and returns the
 * scorer. A node missing any component in `needs` scores 0 with everything.
 */
export interface ConnectionRule<P> {
  id: string;
  label: string;
  defaults: P;
  needs: readonly Component<unknown>[];
  prepare(world: World, params: P): Scorer;
}

/** Turns data components into look components. The only writer of looks. */
export interface Style {
  id: string;
  label: string;
  apply(world: World): void;
}

/**
 * One generator or rule in a slot, with its params. A slot's number is its
 * index in the list, and it keeps that number while switched off: a disabled
 * slot stays in the list with `enabled: false` rather than being removed, so
 * 'rule:2' always means the third slot. Absent means on.
 */
export interface Slot {
  id: string;
  params: Record<string, unknown>;
  enabled?: boolean;
}

export interface DiagramConfig {
  seed: number;
  generators: Slot[];
  rules: Slot[];
  style: string;
}

/** Builds the whole diagram from scratch. Same config and bounds, same world. */
export function build(config: DiagramConfig, bounds: Bounds): World {
  const world = new World();

  // The index is the slot's, not its place among the slots that are on, so
  // turning one slot on or off never renumbers (and reshuffles) another.
  config.generators.forEach((slot, i) => {
    if (slot.enabled === false) return;
    const gen = generators[slot.id];
    if (!gen) throw new Error(`build: no generator "${slot.id}"`);
    const by = `gen:${i}`;
    const before = new Set(world.query(Node));
    gen.run(world, { ...gen.defaults, ...slot.params }, { rng: fork(config.seed, by), bounds });
    for (const n of world.query(Node)) {
      if (!before.has(n)) world.add(n, Origin, { by });
    }
  });

  const ruleSlots = slotScorers(world, config.rules);
  connectAll(world, union(ruleSlots.map((s) => s.score)), fork(config.seed, "connect"));
  for (const c of world.query(Connector)) {
    const { from, to } = world.get(c, Connector)!;
    world.add(c, Origin, { by: `rule:${strongestSlot(ruleSlots, from, to)}` });
  }

  const style = styles[config.style];
  if (!style) throw new Error(`build: no style "${config.style}"`);
  style.apply(world);

  return world;
}

/**
 * Static connection: checks every unordered pair of nodes once, in ascending
 * order, and connects it when rng() < score. One draw per pair whatever the
 * score, so raising a chance only ever adds connectors.
 */
export function connectAll(world: World, score: Scorer, rng: Rng): void {
  const nodes = world.query(Node);
  for (let i = 0; i < nodes.length; i++) {
    for (let j = i + 1; j < nodes.length; j++) {
      if (rng() < score(nodes[i], nodes[j])) connect(world, nodes[i], nodes[j]);
    }
  }
}
