// drawList(world) flattens the world into a plain list of shapes, in paint
// order: connectors first, then nodes on top. It's the renderer's only input,
// so a Canvas renderer can draw the same list later.
//
// It reads look components plus Position, and draws only what has a look: an
// entity the style skipped isn't drawn. A connector's alpha is its Life fade,
// or 1 without Life, so rewiring's connectors fade in and out.

import {
  Caption,
  Connector,
  ConnectorShape,
  Fill,
  Life,
  Node,
  NodeShape,
  Position,
  Stroke,
} from "./components.ts";
import type { Vec2 } from "./components.ts";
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
    }
  /** An open polyline through `points`, in order. */
  | { kind: "path"; points: Vec2[]; stroke: string; width: number; alpha: number }
  /** A quadratic Bézier from (x1, y1) to (x2, y2), pulled toward (cx, cy). */
  | {
      kind: "curve";
      x1: number;
      y1: number;
      cx: number;
      cy: number;
      x2: number;
      y2: number;
      stroke: string;
      width: number;
      alpha: number;
    }
  /** (x, y) is the top-left corner; r is the corner radius. */
  | {
      kind: "rect";
      x: number;
      y: number;
      w: number;
      h: number;
      r: number;
      fill: string;
      stroke?: { colour: string; width: number };
    }
  /** Left-aligned at x, vertically centred on y. */
  | { kind: "text"; x: number; y: number; text: string; size: number; fill: string };

/** How far a curve bows out, as a share of the distance between its ends. */
const CURVE_BEND = 0.2;

/**
 * A rough advance width per character, as a share of the font size. Measuring
 * real text needs a DOM, and drawList has to stay pure and run under node:test.
 */
export const CHAR_WIDTH = 0.6;

export function drawList(world: World): DrawItem[] {
  const items: DrawItem[] = [];

  for (const c of world.query(Connector, ConnectorShape, Stroke)) {
    const { from, to } = world.get(c, Connector)!;
    const a = world.get(from, Position);
    const b = world.get(to, Position);
    if (!a || !b) continue;
    const shape = world.get(c, ConnectorShape)!;
    const { colour: stroke, width } = world.get(c, Stroke)!;
    const alpha = world.get(c, Life)?.fade ?? 1;
    switch (shape.kind) {
      case "straight":
        items.push({ kind: "line", x1: a.x, y1: a.y, x2: b.x, y2: b.y, stroke, width, alpha });
        break;
      case "curve":
        items.push({ kind: "curve", ...curveControl(a, b), stroke, width, alpha });
        break;
      case "elbow":
        items.push({ kind: "path", points: elbow(a, b), stroke, width, alpha });
        break;
    }
  }

  for (const n of world.query(Node, Position, NodeShape, Fill)) {
    const p = world.get(n, Position)!;
    const shape = world.get(n, NodeShape)!;
    const fill = world.get(n, Fill)!.colour;
    switch (shape.kind) {
      case "dot":
        items.push({ kind: "circle", x: p.x, y: p.y, r: shape.size / 2, fill });
        break;
      case "box":
        box(items, p, shape.size, fill, world.get(n, Stroke), world.get(n, Caption));
        break;
      // No style draws rings yet.
    }
  }

  return items;
}

/**
 * An elbow from a to b through the midpoint, with no obstacle routing. It runs
 * along the axis with the larger difference first: horizontal, vertical,
 * horizontal when the ends are further apart across than down, and vertical,
 * horizontal, vertical otherwise.
 */
export function elbow(a: Vec2, b: Vec2): Vec2[] {
  if (Math.abs(b.x - a.x) >= Math.abs(b.y - a.y)) {
    const mx = (a.x + b.x) / 2;
    return [
      { x: a.x, y: a.y },
      { x: mx, y: a.y },
      { x: mx, y: b.y },
      { x: b.x, y: b.y },
    ];
  }
  const my = (a.y + b.y) / 2;
  return [
    { x: a.x, y: a.y },
    { x: a.x, y: my },
    { x: b.x, y: my },
    { x: b.x, y: b.y },
  ];
}

/** A curve's ends and control point: the midpoint, pushed off to the left of a → b. */
function curveControl(a: Vec2, b: Vec2) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  return {
    x1: a.x,
    y1: a.y,
    cx: (a.x + b.x) / 2 - dy * CURVE_BEND,
    cy: (a.y + b.y) / 2 + dx * CURVE_BEND,
    x2: b.x,
    y2: b.y,
  };
}

/**
 * A box centred on p, `h` tall and as wide as its caption needs: the box, then
 * the swatch, then the text, in paint order. Without a caption it's a square.
 */
function box(
  items: DrawItem[],
  p: Vec2,
  h: number,
  fill: string,
  stroke: { colour: string; width: number } | undefined,
  caption: { text: string; size: number; colour: string; swatch?: string } | undefined,
) {
  const pad = h * 0.4;
  const font = caption?.size ?? 0;
  const swatch = caption?.swatch ? font : 0;
  const gap = caption?.swatch && caption.text ? font * 0.5 : 0;
  const textW = caption ? caption.text.length * font * CHAR_WIDTH : 0;
  const w = caption ? pad * 2 + swatch + gap + textW : h;
  const left = p.x - w / 2;

  items.push({
    kind: "rect",
    x: left,
    y: p.y - h / 2,
    w,
    h,
    r: h * 0.15,
    fill,
    ...(stroke && { stroke: { colour: stroke.colour, width: stroke.width } }),
  });
  if (!caption) return;
  if (caption.swatch) {
    items.push({ kind: "rect", x: left + pad, y: p.y - swatch / 2, w: swatch, h: swatch, r: swatch * 0.2, fill: caption.swatch });
  }
  if (caption.text) {
    items.push({ kind: "text", x: left + pad + swatch + gap, y: p.y, text: caption.text, size: font, fill: caption.colour });
  }
}
