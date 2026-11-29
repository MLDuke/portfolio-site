// drawList(world) flattens the world into a plain list of shapes, in paint
// order: connectors first, then nodes on top. It's the renderer's only input,
// so a Canvas renderer can draw the same list later.
//
// It reads look components plus Position, and draws only what has a look: an
// entity the style skipped isn't drawn.

import { Connector, ConnectorShape, Fill, Node, NodeShape, Position, Stroke } from "./components.ts";
import type { World } from "./ecs.ts";

export type DrawItem =
  | { kind: "circle"; x: number; y: number; r: number; fill: string }
  | {
      kind: "line";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      stroke: string;
      width: number;
      alpha: number;
    };

export function drawList(world: World): DrawItem[] {
  const items: DrawItem[] = [];

  for (const c of world.query(Connector, ConnectorShape, Stroke)) {
    const { from, to } = world.get(c, Connector)!;
    const a = world.get(from, Position);
    const b = world.get(to, Position);
    if (!a || !b) continue;
    const shape = world.get(c, ConnectorShape)!;
    const stroke = world.get(c, Stroke)!;
    // Curves and elbows land with the diagram style (MDU-88).
    if (shape.kind !== "straight") continue;
    items.push({
      kind: "line",
      x1: a.x,
      y1: a.y,
      x2: b.x,
      y2: b.y,
      stroke: stroke.colour,
      width: stroke.width,
      alpha: 1,
    });
  }

  for (const n of world.query(Node, Position, NodeShape, Fill)) {
    const p = world.get(n, Position)!;
    const shape = world.get(n, NodeShape)!;
    // Rings and boxes land with the diagram style (MDU-88).
    if (shape.kind !== "dot") continue;
    items.push({ kind: "circle", x: p.x, y: p.y, r: shape.size / 2, fill: world.get(n, Fill)!.colour });
  }

  return items;
}
