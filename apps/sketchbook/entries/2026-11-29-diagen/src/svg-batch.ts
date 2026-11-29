// The SVG renderer's one optimisation. Thousands of <line> and <circle>
// elements are slow to diff and paint every frame in live mode, so a run of
// lines that share a stroke becomes one <path>, and a run of dots that share
// a fill becomes another. Only neighbours merge, so paint order is kept.
//
// Translucent lines (rewiring's fading connectors) merge by alpha bucket: a
// run of same-stroke lines becomes one path per bucket, full opacity first if
// it came first. Alpha is rounded to ALPHA_STEPS levels, and a line that rounds
// to 0 isn't drawn. So a few hundred fading connectors cost at most
// ALPHA_STEPS paths, not hundreds of elements. Within a bucket, strokes that
// cross don't darken each other the way separate translucent lines would;
// for thin lines that are only translucent while they fade, nobody can tell.
//
// Anything else in the draw list passes through untouched.

import type { DrawItem } from "./draw.ts";

export type Batched =
  | DrawItem
  /** alpha is absent at full opacity. */
  | { kind: "lines"; d: string; stroke: string; width: number; alpha?: number }
  | { kind: "dots"; d: string; fill: string };

/** How many opacity levels translucent lines are rounded to. */
export const ALPHA_STEPS = 16;

// Coordinates to a hundredth of a pixel: shorter path strings, same picture.
const n = (v: number) => Math.round(v * 100) / 100;

export function batch(items: readonly DrawItem[]): Batched[] {
  const out: Batched[] = [];
  // The open run: dots of one fill, or lines of one stroke and width, with
  // their path parts by alpha bucket (in the order the buckets first appear).
  let dots: { fill: string; parts: string[] } | null = null;
  let lines: { stroke: string; width: number; buckets: Map<number, string[]> } | null = null;

  const flush = () => {
    if (dots) out.push({ kind: "dots", fill: dots.fill, d: dots.parts.join("") });
    if (lines) {
      for (const [step, parts] of lines.buckets) {
        const d = parts.join("");
        out.push(
          step === ALPHA_STEPS
            ? { kind: "lines", stroke: lines.stroke, width: lines.width, d }
            : { kind: "lines", stroke: lines.stroke, width: lines.width, alpha: step / ALPHA_STEPS, d },
        );
      }
    }
    dots = null;
    lines = null;
  };

  for (const item of items) {
    if (item.kind === "line") {
      if (!(lines && lines.stroke === item.stroke && lines.width === item.width)) {
        flush();
        lines = { stroke: item.stroke, width: item.width, buckets: new Map() };
      }
      const step = Math.round(Math.min(1, Math.max(0, item.alpha)) * ALPHA_STEPS);
      if (step === 0) continue;
      let parts = lines.buckets.get(step);
      if (!parts) {
        parts = [];
        lines.buckets.set(step, parts);
      }
      parts.push(`M${n(item.x1)} ${n(item.y1)}L${n(item.x2)} ${n(item.y2)}`);
    } else if (item.kind === "circle") {
      if (!(dots && dots.fill === item.fill)) {
        flush();
        dots = { fill: item.fill, parts: [] };
      }
      // Two half-circle arcs from the left edge round and back.
      const r = n(item.r);
      dots.parts.push(
        `M${n(item.x - item.r)} ${n(item.y)}a${r} ${r} 0 1 0 ${n(2 * item.r)} 0a${r} ${r} 0 1 0 ${n(-2 * item.r)} 0`,
      );
    } else {
      flush();
      out.push(item);
    }
  }
  flush();
  return out;
}
