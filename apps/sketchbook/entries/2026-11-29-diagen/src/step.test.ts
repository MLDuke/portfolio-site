import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Node, Position } from "./components.ts";
import { TICK } from "./clock.ts";
import { drawList } from "./draw.ts";
import { World } from "./ecs.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build, step, ticksRun } from "./pipeline.ts";
import { hashDrawList, nodePositions } from "./testing.ts";

const bounds = { width: 600, height: 400 };

const config = (seed = 42, systems = [{ id: "force", params: {} }]): DiagramConfig => ({
  seed,
  generators: [{ id: "scatter", params: { count: 80 } }],
  rules: [{ id: "random-chance", params: { p: 0.04 } }],
  style: "network",
  systems,
});

function live(c: DiagramConfig, ticks: number) {
  const w = build(c, bounds);
  for (let t = 0; t < ticks; t++) step(w, c, TICK);
  return w;
}

describe("step", () => {
  it("gives identical positions after N ticks from the same seed", () => {
    assert.deepEqual(nodePositions(live(config(), 120)), nodePositions(live(config(), 120)));
  });

  it("gives the same draw list after 300 ticks, run twice", () => {
    const a = hashDrawList(drawList(live(config(), 300)));
    const b = hashDrawList(drawList(live(config(), 300)));
    assert.equal(a, b);
    assert.notEqual(a, hashDrawList(drawList(live(config(43), 300))));
  });

  it("moves the nodes", () => {
    const c = config();
    assert.notDeepEqual(nodePositions(live(c, 10)), nodePositions(build(c, bounds)));
  });

  it("doesn't change what build() makes", () => {
    const { systems: _, ...withoutSystems } = config();
    assert.deepEqual(nodePositions(build(config(), bounds)), nodePositions(build(withoutSystems, bounds)));
  });

  it("does nothing but count with no systems", () => {
    const c = config(42, []);
    const w = live(c, 30);
    assert.deepEqual(nodePositions(w), nodePositions(build(c, bounds)));
    assert.equal(ticksRun(w), 30);
  });

  it("counts ticks per world", () => {
    const c = config();
    const w = build(c, bounds);
    assert.equal(ticksRun(w), 0);
    step(w, c, TICK);
    step(w, c, TICK);
    assert.equal(ticksRun(w), 2);
    assert.equal(ticksRun(build(c, bounds)), 0);
  });

  it("rejects a world build() didn't make, or an unknown system", () => {
    const w = new World();
    const n = w.spawn();
    w.add(n, Node);
    w.add(n, Position, { x: 0, y: 0 });
    assert.throws(() => step(w, config(), TICK), /wasn't made by build/);
    assert.throws(() => step(build(config(), bounds), config(42, [{ id: "nope", params: {} }]), TICK), /no system/);
  });
});
