// Contract tests over every registered style: a style writes look components
// and nothing else.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Colour, Connector, Fill, Node, NodeShape, Stroke } from "./components.ts";
import { World } from "./ecs.ts";
import { generators } from "./generators/index.ts";
import { connectAll } from "./pipeline.ts";
import { fork } from "./rng.ts";
import { styles } from "./styles.ts";
import { dataSnapshot } from "./testing.ts";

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
});
