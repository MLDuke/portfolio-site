// Helpers shared by the tests. Not used by the sketch.

import { dataComponents, lookComponents, Node, Position } from "./components.ts";
import type { Component } from "./ecs.ts";
import type { World } from "./ecs.ts";
import type { DrawItem } from "./draw.ts";
import type { ImageSource } from "./image.ts";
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

/** An image made pixel by pixel: `at` gives each pixel's [r, g, b] or [r, g, b, a]. */
export function makeImage(width: number, height: number, at: (px: number, py: number) => number[]): ImageSource {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let py = 0; py < height; py++) {
    for (let px = 0; px < width; px++) {
      const [r, g, b, a = 255] = at(px, py);
      data.set([r, g, b, a], (py * width + px) * 4);
    }
  }
  return { width, height, data };
}

/** A smooth colour field with no two pixels alike, for the generator contract tests. */
export const gradientImage = makeImage(64, 48, (px, py) => [px * 4, py * 5, 255 - (px + py) * 2]);

export function nodePositions(world: World) {
  return world.query(Node).map((n) => world.get(n, Position)!);
}
