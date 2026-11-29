import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Connector, Node, Origin } from "./components.ts";
import { drawList } from "./draw.ts";
import { World } from "./ecs.ts";
import { generators } from "./generators/index.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build, connectAll } from "./pipeline.ts";
import { fork } from "./rng.ts";
import { hashDrawList, nodePositions } from "./testing.ts";

const bounds = { width: 600, height: 400 };

function config(over: { seed?: number; count?: number; p?: number } = {}): DiagramConfig {
  return {
    seed: over.seed ?? 42,
    generators: [{ id: "scatter", params: { count: over.count ?? 60 } }],
    rules: [{ id: "random-chance", params: { p: over.p ?? 0.05 } }],
    style: "network",
  };
}

const connectors = (w: World) => w.query(Connector).length;

describe("build", () => {
  it("makes no connectors at p = 0", () => {
    assert.equal(connectors(build(config({ p: 0 }), bounds)), 0);
  });

  it("connects every pair at p = 1", () => {
    const n = 25;
    assert.equal(connectors(build(config({ count: n, p: 1 }), bounds)), (n * (n - 1)) / 2);
  });

  it("keeps every node in bounds", () => {
    for (const { x, y } of nodePositions(build(config({ count: 500 }), bounds))) {
      assert.ok(x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height);
    }
  });

  it("builds the same draw list from the same config", () => {
    const a = hashDrawList(drawList(build(config(), bounds)));
    const b = hashDrawList(drawList(build(config(), bounds)));
    assert.equal(a, b);
    assert.notEqual(a, hashDrawList(drawList(build(config({ seed: 43 }), bounds))));
  });

  it("doesn't move the nodes when p changes", () => {
    const low = build(config({ p: 0.01 }), bounds);
    const high = build(config({ p: 0.3 }), bounds);
    assert.deepEqual(nodePositions(low), nodePositions(high));
    assert.ok(connectors(high) > connectors(low));
  });

  it("only adds connectors as p rises", () => {
    const pairsOf = (w: World) =>
      new Set(w.query(Connector).map((c) => {
        const { from, to } = w.get(c, Connector)!;
        return `${from}:${to}`;
      }));
    const low = pairsOf(build(config({ p: 0.05 }), bounds));
    const high = pairsOf(build(config({ p: 0.2 }), bounds));
    for (const pair of low) assert.ok(high.has(pair), pair);
  });

  it("tags each node with its generator slot", () => {
    const w = build(config({ count: 5 }), bounds);
    for (const n of w.query(Node)) assert.deepEqual(w.get(n, Origin), { by: "gen:0" });
  });

  it("rejects an unknown generator or style", () => {
    assert.throws(() => build({ ...config(), generators: [{ id: "nope", params: {} }] }, bounds), /no generator/);
    assert.throws(() => build({ ...config(), style: "nope" }, bounds), /no style/);
  });
});

describe("connectAll", () => {
  it("scores each unordered pair exactly once", () => {
    const n = 40;
    const world = new World();
    generators.scatter.run(world, { count: n }, { rng: fork(1, "gen:0"), bounds });
    let calls = 0;
    const seen = new Set<string>();
    connectAll(
      world,
      (a, b) => {
        calls++;
        seen.add(a < b ? `${a}:${b}` : `${b}:${a}`);
        return 0.5;
      },
      fork(1, "connect"),
    );
    assert.equal(calls, (n * (n - 1)) / 2);
    assert.equal(seen.size, calls);
  });
});
