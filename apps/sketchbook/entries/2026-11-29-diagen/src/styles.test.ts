// Contract tests over every registered style: a style writes look components
// and nothing else.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  Caption,
  Colour,
  Connector,
  ConnectorShape,
  Fill,
  Label,
  lookComponents,
  Node,
  NodeShape,
  Stroke,
  Weight,
} from "./components.ts";
import { World } from "./ecs.ts";
import { generators } from "./generators/index.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build, connectAll } from "./pipeline.ts";
import { fork } from "./rng.ts";
import { dotSize, restyle, styles } from "./styles.ts";
import { dataSnapshot, snapshot } from "./testing.ts";

function graph(seed: number) {
  const world = new World();
  generators.scatter.run(world, { count: 30 }, { rng: fork(seed, "gen:0"), bounds: { width: 400, height: 300 } });
  connectAll(world, () => 0.2, fork(seed, "connect"));
  const [first] = world.query(Node);
  world.add(first, Colour, { r: 255, g: 0, b: 0 });
  return world;
}

for (const [id, style] of Object.entries(styles)) {
  describe(`style ${id}`, () => {
    it("changes only look components, and leaves Position alone", () => {
      const world = graph(1);
      const before = dataSnapshot(world);
      style.apply(world);
      assert.equal(dataSnapshot(world), before);
    });

    it("gives every node and connector a look", () => {
      const world = graph(2);
      style.apply(world);
      for (const n of world.query(Node)) assert.ok(world.has(n, NodeShape) && world.has(n, Fill), `node ${n}`);
      for (const c of world.query(Connector)) assert.ok(world.has(c, Stroke), `connector ${c}`);
    });
  });
}

describe("network style", () => {
  it("fills a node with its Colour when it has one", () => {
    const world = graph(3);
    styles.network.apply(world);
    const [first, second] = world.query(Node);
    assert.equal(world.get(first, Fill)!.colour, "rgb(255 0 0)");
    assert.notEqual(world.get(second, Fill)!.colour, "rgb(255 0 0)");
  });

  it("sizes a node by its Weight, area in proportion, and leaves the rest alike", () => {
    const world = graph(3);
    const [a, b, c, d] = world.query(Node);
    world.add(a, Weight, { value: 0.04 });
    world.add(b, Weight, { value: 0.16 });
    styles.network.apply(world);
    const size = (n: number) => world.get(n, NodeShape)!.size;
    assert.ok(Math.abs(size(b) - dotSize(0) - 2 * (size(a) - dotSize(0))) < 1e-9);
    assert.equal(size(c), size(d));
    assert.equal(size(c), dotSize(undefined));
  });
});

describe("every style", () => {
  it("sets a ConnectorShape on every connector", () => {
    for (const [id, style] of Object.entries(styles)) {
      const world = graph(4);
      style.apply(world);
      for (const c of world.query(Connector)) assert.ok(world.has(c, ConnectorShape), `${id}: connector ${c}`);
    }
  });
});

describe("diagram style", () => {
  it("captions a node with its Label, or with a generated one", () => {
    const world = graph(5);
    const [first, second] = world.query(Node);
    world.add(first, Label, { text: "Entry" });
    styles.diagram.apply(world);
    assert.equal(world.get(first, Caption)!.text, "Entry");
    assert.equal(world.get(second, Caption)!.text, `N${second}`);
  });

  it("shows a swatch only for a node with a Colour", () => {
    const world = graph(6);
    styles.diagram.apply(world);
    const [first, second] = world.query(Node);
    assert.equal(world.get(first, Caption)!.swatch, "rgb(255 0 0)");
    assert.equal(world.get(second, Caption)!.swatch, undefined);
  });
});

describe("restyle", () => {
  const config: DiagramConfig = {
    seed: 7,
    generators: [{ id: "scatter", params: { count: 25 } }],
    rules: [{ id: "random-chance", params: { p: 0.2 } }],
    style: "network",
  };
  const bounds = { width: 400, height: 300 };

  it("switches looks without moving a node or changing a connection", () => {
    const world = build(config, bounds);
    const before = dataSnapshot(world);
    for (const id of [...Object.keys(styles), "network"]) {
      restyle(world, id);
      assert.equal(dataSnapshot(world), before, id);
    }
  });

  it("leaves the same look as building with that style", () => {
    for (const id of Object.keys(styles)) {
      const switched = restyle(build({ ...config, style: "diagram" }, bounds), id);
      const built = build({ ...config, style: id }, bounds);
      assert.equal(snapshot(switched, lookComponents), snapshot(built, lookComponents), id);
    }
  });

  it("throws for an unknown style", () => {
    assert.throws(() => restyle(new World(), "nope"), /no style "nope"/);
  });
});
