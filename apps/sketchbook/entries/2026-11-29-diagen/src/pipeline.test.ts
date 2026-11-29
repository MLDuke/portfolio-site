import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Connector, Node, Origin, Position } from "./components.ts";
import { drawList } from "./draw.ts";
import { World } from "./ecs.ts";
import { generators } from "./generators/index.ts";
import type { DiagramConfig, Slot } from "./pipeline.ts";
import { build, connectAll, nodesPlaced } from "./pipeline.ts";
import { fork } from "./rng.ts";
import { prepareRule, rules } from "./rules/index.ts";
import { gradientImage, hashDrawList, nodePositions } from "./testing.ts";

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

describe("generator slots", () => {
  const slot1: Slot = { id: "scatter", params: { count: 40 } };
  const slot3: Slot = { id: "jittered-grid", params: { cols: 6, rows: 4, jitter: 0.4 } };
  const withSlot2 = (slot2: Slot): DiagramConfig => ({ ...config(), generators: [slot1, slot2, slot3] });

  /** Positions of the nodes slot `by` made, in the order it made them. */
  const positionsBy = (w: World, by: string) =>
    w.query(Node).filter((n) => w.get(n, Origin)!.by === by).map((n) => w.get(n, Position)!);

  it("doesn't move slots 1 and 3 when slot 2 turns on or its params change", () => {
    const off = build(withSlot2({ id: "poisson-disk", params: { minDistance: 40 }, enabled: false }), bounds);
    const variants = [
      { id: "poisson-disk", params: { minDistance: 40 } },
      { id: "poisson-disk", params: { minDistance: 90 } },
      { id: "scatter", params: { count: 200 } },
    ];
    for (const slot2 of variants) {
      const on = build(withSlot2(slot2), bounds);
      assert.ok(positionsBy(on, "gen:1").length > 0);
      assert.deepEqual(positionsBy(on, "gen:0"), positionsBy(off, "gen:0"));
      assert.deepEqual(positionsBy(on, "gen:2"), positionsBy(off, "gen:2"));
    }
  });

  it("places nothing for a slot that's off, and keeps the others' Origin", () => {
    const w = build(withSlot2({ id: "scatter", params: { count: 30 }, enabled: false }), bounds);
    const origins = new Set(w.query(Node).map((n) => w.get(n, Origin)!.by));
    assert.deepEqual([...origins].sort(), ["gen:0", "gen:2"]);
    assert.equal(positionsBy(w, "gen:0").length, 40);
    assert.equal(positionsBy(w, "gen:2").length, 24);
  });

  it("gives each slot its own stream", () => {
    const same: Slot = { id: "scatter", params: { count: 20 } };
    const w = build({ ...config(), generators: [same, same] }, bounds);
    assert.notDeepEqual(positionsBy(w, "gen:0"), positionsBy(w, "gen:1"));
  });
});

describe("maxNodes", () => {
  const slots: Slot[] = [
    { id: "scatter", params: { count: 30 } },
    { id: "jittered-grid", params: { cols: 5, rows: 4, jitter: 0.4 } },
  ];
  const capped = (maxNodes?: number): DiagramConfig => ({ ...config(), generators: slots, maxNodes });

  it("keeps the first nodes placed, in slot order, and counts them all", () => {
    const all = build(capped(), bounds);
    const some = build(capped(40), bounds);
    assert.equal(nodePositions(all).length, 50);
    assert.deepEqual(nodePositions(some), nodePositions(all).slice(0, 40));
    assert.equal(nodesPlaced(some), 50);
    assert.equal(nodesPlaced(all), 50);
  });

  it("drops nodes before connecting, so no connector reaches a dropped node", () => {
    const w = build({ ...capped(10), rules: [{ id: "random-chance", params: { p: 1 } }] }, bounds);
    assert.equal(connectors(w), (10 * 9) / 2);
  });

  it("is the same as asking scatter for fewer nodes", () => {
    const fewer = build(config({ count: 25 }), bounds);
    const capAt = build({ ...config({ count: 60 }), maxNodes: 25 }, bounds);
    assert.deepEqual(nodePositions(capAt), nodePositions(fewer));
  });
});

describe("build with rule slots", () => {
  const withRules = (rules: DiagramConfig["rules"]): DiagramConfig => ({ ...config(), rules });
  const origins = (w: World) => w.query(Connector).map((c) => w.get(c, Origin)?.by);

  it("doesn't move the nodes when the rules change", () => {
    const one = build(config(), bounds);
    const other = build(
      withRules([
        { id: "k-nearest", params: { k: 4 } },
        { id: "distance", params: {} },
      ]),
      bounds,
    );
    assert.deepEqual(nodePositions(one), nodePositions(other));
  });

  it("tags each connector with the slot that gave it the highest chance", () => {
    // k-nearest scores 1 for its pairs and beats p = 0.2; the rest come from slot 1.
    const w = build(
      withRules([
        { id: "random-chance", params: { p: 0.2 } },
        { id: "k-nearest", params: { k: 1 } },
      ]),
      bounds,
    );
    const knn = prepareRule(w, rules["k-nearest"], { k: 1 });
    for (const c of w.query(Connector)) {
      const { from, to } = w.get(c, Connector)!;
      assert.equal(w.get(c, Origin)?.by, knn(from, to) === 1 ? "rule:1" : "rule:0");
    }
    assert.deepEqual(new Set(origins(w)), new Set(["rule:0", "rule:1"]));
  });

  it("keeps a slot's number when an earlier one is switched off", () => {
    const w = build(
      withRules([
        { id: "random-chance", params: { p: 1 }, enabled: false },
        { id: "random-chance", params: { p: 0.1 } },
      ]),
      bounds,
    );
    assert.ok(connectors(w) > 0);
    assert.deepEqual(new Set(origins(w)), new Set(["rule:1"]));
  });

  it("builds the same as one rule alone when the other slots are off", () => {
    const alone = build(config(), bounds);
    const slotted = build(
      withRules([
        { id: "random-chance", params: { p: 0.05 } },
        { id: "distance", params: {}, enabled: false },
      ]),
      bounds,
    );
    assert.equal(hashDrawList(drawList(alone)), hashDrawList(drawList(slotted)));
  });
});

describe("build with an image", () => {
  const withImage: DiagramConfig = {
    seed: 3,
    generators: [
      { id: "scatter", params: { count: 20 } },
      { id: "image-palette", params: { k: 6 } },
    ],
    rules: [{ id: "colour-similarity", params: { threshold: 0.2, softness: 0 } }],
    style: "network",
  };
  const fromSlot = (w: World, by: string) => w.query(Node).filter((n) => w.get(n, Origin)?.by === by);

  it("hands the image to the generators", () => {
    const w = build(withImage, bounds, gradientImage);
    assert.equal(fromSlot(w, "gen:1").length, 6);
    assert.ok(connectors(w) > 0, "no palette colours were close enough to connect");
  });

  it("places no image nodes without an image, and leaves the other slots alone", () => {
    const w = build(withImage, bounds);
    assert.equal(fromSlot(w, "gen:1").length, 0);
    assert.deepEqual(nodePositions(w), nodePositions(build(withImage, bounds, gradientImage)).slice(0, 20));
  });

  it("builds the same world from the same image", () => {
    const a = hashDrawList(drawList(build(withImage, bounds, gradientImage)));
    assert.equal(a, hashDrawList(drawList(build(withImage, bounds, gradientImage))));
    assert.notEqual(a, hashDrawList(drawList(build({ ...withImage, seed: 4 }, bounds, gradientImage))));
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
