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
import type { ImageSource } from "./image.ts";
import type { Rng } from "./rng.ts";
import { fork } from "./rng.ts";
import { slotScorers, strongestSlot, union } from "./rules/index.ts";
import { styles } from "./styles.ts";
import { systems } from "./systems/index.ts";

export interface Bounds {
  width: number;
  height: number;
}

export interface Ctx {
  rng: Rng;
  /** Nodes go in [0, width] × [0, height]. */
  bounds: Bounds;
  /** The source image, decoded, for the image generators. Absent when none is loaded. */
  image?: ImageSource;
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
 * What a tick system gets beyond Ctx: the config's rule slots as they are at
 * this tick, so a rule changed mid-run reaches rewiring without a rebuild.
 */
export interface TickCtx extends Ctx {
  rules: Slot[];
}

/**
 * Runs once per tick in live mode. Writes data components only (Position,
 * Velocity, Life, and connectors with their Origin). dt is the tick's fixed
 * length in seconds, never the frame's, so a run replays the same on any machine.
 */
export interface TickSystem<P> {
  id: string;
  label: string;
  defaults: P;
  step(world: World, params: P, dt: number, ctx: TickCtx): void;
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
  /** Tick systems, run in order by step(). Live mode only; build() ignores them. */
  systems?: Slot[];
  /**
   * At most this many nodes: the first ones placed, in slot order. The rest
   * are dropped before connecting. Live mode sets it to its node budget.
   */
  maxNodes?: number;
}

/**
 * Builds the whole diagram from scratch. Same config, bounds and image, same
 * world. The image goes to every generator on ctx.image.
 */
export function build(config: DiagramConfig, bounds: Bounds, image?: ImageSource): World {
  const world = new World();

  // The index is the slot's, not its place among the slots that are on, so
  // turning one slot on or off never renumbers (and reshuffles) another.
  config.generators.forEach((slot, i) => {
    if (slot.enabled === false) return;
    const gen = generators[slot.id];
    if (!gen) throw new Error(`build: no generator "${slot.id}"`);
    const by = `gen:${i}`;
    const before = new Set(world.query(Node));
    gen.run(world, { ...gen.defaults, ...slot.params }, { rng: fork(config.seed, by), bounds, image });
    for (const n of world.query(Node)) {
      if (!before.has(n)) world.add(n, Origin, { by });
    }
  });

  const placed = world.query(Node);
  if (config.maxNodes !== undefined) for (const n of placed.slice(Math.max(0, config.maxNodes))) world.despawn(n);

  const ruleSlots = slotScorers(world, config.rules);
  connectAll(world, union(ruleSlots.map((s) => s.score)), fork(config.seed, "connect"));
  for (const c of world.query(Connector)) {
    const { from, to } = world.get(c, Connector)!;
    world.add(c, Origin, { by: `rule:${strongestSlot(ruleSlots, from, to)}` });
  }

  const style = styles[config.style];
  if (!style) throw new Error(`build: no style "${config.style}"`);
  style.apply(world);

  runs.set(world, { bounds, rng: fork(config.seed, "tick"), ticks: 0, placed: placed.length });
  return world;
}

// What step() needs that the world doesn't hold: the bounds it was built in,
// and its one tick stream, forked once so every tick draws the next numbers.
// `placed` is how many nodes the generators placed, before maxNodes dropped any.
const runs = new WeakMap<World, { bounds: Bounds; rng: Rng; ticks: number; placed: number }>();

/**
 * Runs one tick of length dt: every enabled system in config.systems, in order. The
 * world must come from build(), and is changed in place. The tick stream was
 * forked from the seed it was built with, so the same config and the same
 * ticks give the same world. Systems see config.rules as passed to this tick,
 * which may differ from the rules the world was built with.
 */
export function step(world: World, config: DiagramConfig, dt: number): void {
  const run = runs.get(world);
  if (!run) throw new Error("step: the world wasn't made by build()");
  for (const slot of config.systems ?? []) {
    if (slot.enabled === false) continue;
    const system = systems[slot.id];
    if (!system) throw new Error(`step: no system "${slot.id}"`);
    system.step(world, { ...system.defaults, ...slot.params }, dt, {
      rng: run.rng,
      bounds: run.bounds,
      rules: config.rules,
    });
  }
  run.ticks++;
}

/** How many nodes the generators placed, counting any that maxNodes dropped. */
export function nodesPlaced(world: World): number {
  return runs.get(world)?.placed ?? 0;
}

/** How many ticks step() has run on this world. 0 for a fresh build. */
export function ticksRun(world: World): number {
  return runs.get(world)?.ticks ?? 0;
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
