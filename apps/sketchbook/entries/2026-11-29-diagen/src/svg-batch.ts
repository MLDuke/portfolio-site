// The SVG renderer's one optimisation. Thousands of <line> and <circle>
// elements are slow to diff and paint every frame in live mode, so a run of
// lines that share a stroke becomes one <path>, and a run of dots that share
// a fill becomes another. Only neighbours merge, so paint order is kept.
//
// Lines merge only at full opacity: in one path, overlapping strokes don't
// darken where they cross the way separate translucent lines do.
//
// Anything else in the draw list passes through untouched.

import type { DrawItem } from "./draw.ts";

export type Batched =
  | DrawItem
  | { kind: "lines"; d: string; stroke: string; width: number }
  | { kind: "dots"; d: string; fill: string };

// Coordinates to a hundredth of a pixel: shorter path strings, same picture.
const n = (v: number) => Math.round(v * 100) / 100;

export function batch(items: readonly DrawItem[]): Batched[] {
  const out: Batched[] = [];
  let parts: string[] = [];
  let run: { kind: "lines"; stroke: string; width: number } | { kind: "dots"; fill: string } | null = null;

  const flush = () => {
    if (run) out.push({ ...run, d: parts.join("") });
    run = null;
    parts = [];
  };

  for (const item of items) {
    if (item.kind === "line" && item.alpha === 1) {
      if (!(run?.kind === "lines" && run.stroke === item.stroke && run.width === item.width)) {
        flush();
        run = { kind: "lines", stroke: item.stroke, width: item.width };
      }
      parts.push(`M${n(item.x1)} ${n(item.y1)}L${n(item.x2)} ${n(item.y2)}`);
    } else if (item.kind === "circle") {
      if (!(run?.kind === "dots" && run.fill === item.fill)) {
        flush();
        run = { kind: "dots", fill: item.fill };
      }
      // Two half-circle arcs from the left edge round and back.
      const r = n(item.r);
      parts.push(`M${n(item.x - item.r)} ${n(item.y)}a${r} ${r} 0 1 0 ${n(2 * item.r)} 0a${r} ${r} 0 1 0 ${n(-2 * item.r)} 0`);
    } else {
      flush();
      out.push(item);
    }
  }
  flush();
  return out;
}
