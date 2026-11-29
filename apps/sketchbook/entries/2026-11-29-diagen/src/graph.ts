// Connectors between nodes. A connector is an entity with a Connector
// component; this module keeps a per-world index of them, keyed by unordered
// node pair, so there is at most one connector per pair and lookups are cheap.
//
// Make and remove connectors only through connect / disconnect / removeNode.
// The index tolerates a connector despawned behind its back (it checks
// liveness on read), but it won't see one added with world.add(Connector).

import { Connector, Node } from "./components.ts";
import type { Entity, World } from "./ecs.ts";

interface Index {
  byPair: Map<string, Entity>;
  byNode: Map<Entity, Set<Entity>>;
}

const indexes = new WeakMap<World, Index>();

function indexOf(world: World): Index {
  let index = indexes.get(world);
  if (!index) {
    index = { byPair: new Map(), byNode: new Map() };
    indexes.set(world, index);
  }
  return index;
}

/** The same key for (a, b) and (b, a). */
export function pairKey(a: Entity, b: Entity): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function isLiveConnector(world: World, c: Entity): boolean {
  return world.isAlive(c) && world.has(c, Connector);
}

/** The connector between a and b, in either direction, if there is one. */
export function connectorBetween(world: World, a: Entity, b: Entity): Entity | undefined {
  const { byPair } = indexOf(world);
  const key = pairKey(a, b);
  const c = byPair.get(key);
  if (c === undefined) return undefined;
  if (isLiveConnector(world, c)) return c;
  byPair.delete(key);
  return undefined;
}

/**
 * Connects nodes a and b and returns the connector. If they're already
 * connected, in either direction, returns the existing connector unchanged.
 * Add Origin, Weight and the rest to the returned entity yourself.
 */
export function connect(world: World, a: Entity, b: Entity): Entity {
  if (a === b) throw new Error(`connect: node ${a} can't connect to itself`);
  for (const n of [a, b]) {
    if (!world.isAlive(n) || !world.has(n, Node)) {
      throw new Error(`connect: ${n} is not a live node`);
    }
  }

  const existing = connectorBetween(world, a, b);
  if (existing !== undefined) return existing;

  const c = world.spawn();
  world.add(c, Connector, { from: a, to: b });

  const { byPair, byNode } = indexOf(world);
  byPair.set(pairKey(a, b), c);
  for (const n of [a, b]) {
    let set = byNode.get(n);
    if (!set) {
      set = new Set();
      byNode.set(n, set);
    }
    set.add(c);
  }
  return c;
}

/** Removes connector c. A no-op if it's already gone or isn't a connector. */
export function disconnect(world: World, c: Entity): void {
  const link = world.get(c, Connector);
  if (!link) return;
  const { byPair, byNode } = indexOf(world);
  const key = pairKey(link.from, link.to);
  if (byPair.get(key) === c) byPair.delete(key);
  byNode.get(link.from)?.delete(c);
  byNode.get(link.to)?.delete(c);
  world.despawn(c);
}

/** The connectors touching node n, in ascending order. */
export function connectorsOf(world: World, n: Entity): Entity[] {
  const set = indexOf(world).byNode.get(n);
  if (!set) return [];
  const out: Entity[] = [];
  for (const c of set) {
    if (isLiveConnector(world, c)) out.push(c);
    else set.delete(c);
  }
  return out.sort((x, y) => x - y);
}

/** Despawns node n and every connector touching it. */
export function removeNode(world: World, n: Entity): void {
  for (const c of connectorsOf(world, n)) disconnect(world, c);
  indexOf(world).byNode.delete(n);
  world.despawn(n);
}
