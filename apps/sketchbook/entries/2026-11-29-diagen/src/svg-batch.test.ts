import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DrawItem } from "./draw.ts";
import { batch } from "./svg-batch.ts";

type Line = Extract<DrawItem, { kind: "line" }>;

const line = (x: number, stroke = "#888", alpha = 1): Line => ({
  kind: "line",
  x1: x,
  y1: 0,
  x2: x + 10,
  y2: 5,
  stroke,
  width: 1,
  alpha,
});
const dot = (x: number, fill = "#fff"): DrawItem => ({ kind: "circle", x, y: 4, r: 2, fill });

describe("batch", () => {
  it("merges a run of matching lines into one path", () => {
    assert.deepEqual(batch([line(0), line(20)]), [
      { kind: "lines", stroke: "#888", width: 1, d: "M0 0L10 5M20 0L30 5" },
    ]);
  });

  it("merges a run of same-fill dots into one path of circles", () => {
    assert.deepEqual(batch([dot(10)]), [{ kind: "dots", fill: "#fff", d: "M8 4a2 2 0 1 0 4 0a2 2 0 1 0 -4 0" }]);
  });

  it("keeps paint order: only neighbours merge", () => {
    const out = batch([line(0), dot(1), line(2), line(3, "#f00"), dot(4, "#0f0"), dot(5, "#0f0")]);
    assert.deepEqual(out.map((b) => b.kind), ["lines", "dots", "lines", "lines", "dots"]);
  });

  it("leaves translucent lines alone", () => {
    const faded = line(0, "#888", 0.5);
    assert.deepEqual(batch([line(0), faded, line(1)]).map((b) => b.kind), ["lines", "line", "lines"]);
  });

  it("rounds to a hundredth of a pixel", () => {
    const [b] = batch([{ ...line(0), x1: 1.23456 }]);
    assert.ok(b.kind === "lines" && b.d.startsWith("M1.23 0"));
  });

  it("is empty for an empty list", () => {
    assert.deepEqual(batch([]), []);
  });
});
