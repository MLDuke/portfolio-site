// Helpers shared by the tests. Not used by the sketch.

import { dataComponents, lookComponents, Node, Position } from "./components.ts";
import type { Component } from "./ecs.ts";
import type { World } from "./ecs.ts";
import type { DrawItem } from "./draw.ts";
import { fnv1a } from "./rng.ts";

/** Every live entity's values for the given components, as a comparable string. */
export function snapshot(world: World, components: readonly Component<unknown>[]): string {
  const rows = world.query().map((e) => {
    const row: Record<string, unknown> = { e };
    for (const c of components) if (world.has(e, c)) row[c.name] = world.get(e, c);
    return row;
  });
  return JSON.stringify(rows);
}

export const dataSnapshot = (world: World) => snapshot(world, dataComponents);

/** The look components anyone has written, by name. */
export function looksWritten(world: World): string[] {
  return lookComponents.filter((c) => world.query(c).length > 0).map((c) => c.name);
}

export function hashDrawList(items: DrawItem[]): number {
  return fnv1a(JSON.stringify(items));
}

export function nodePositions(world: World) {
  return world.query(Node).map((n) => world.get(n, Position)!);
}
