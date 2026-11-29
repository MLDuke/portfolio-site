// Contract tests over every registered generator. A new generator is covered
// by adding it to the registry.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Node, Position } from "../components.ts";
import { World } from "../ecs.ts";
import { fork } from "../rng.ts";
import { dataSnapshot, looksWritten } from "../testing.ts";
import { generators } from "./index.ts";

const bounds = { width: 640, height: 400 };

function run(id: string, seed: number) {
  const gen = generators[id];
  const world = new World();
  gen.run(world, gen.defaults, { rng: fork(seed, "gen:0"), bounds });
  return world;
}

for (const id of Object.keys(generators)) {
  describe(`generator ${id}`, () => {
    it("places nodes", () => {
      assert.ok(run(id, 1).query(Node).length > 0);
    });

    it("gives the same output for the same seed", () => {
      assert.equal(dataSnapshot(run(id, 7)), dataSnapshot(run(id, 7)));
      assert.notEqual(dataSnapshot(run(id, 7)), dataSnapshot(run(id, 8)));
    });

    it("keeps every node in bounds", () => {
      const world = run(id, 3);
      for (const n of world.query(Node)) {
        const p = world.get(n, Position);
        assert.ok(p, `node ${n} has no Position`);
        assert.ok(p.x >= 0 && p.x <= bounds.width && p.y >= 0 && p.y <= bounds.height, `node ${n} at ${p.x}, ${p.y}`);
      }
    });

    it("writes no look component", () => {
      assert.deepEqual(looksWritten(run(id, 5)), []);
    });
  });
}

describe("scatter", () => {
  it("places exactly count nodes", () => {
    const world = new World();
    generators.scatter.run(world, { count: 37 }, { rng: fork(1, "gen:0"), bounds });
    assert.equal(world.query(Node).length, 37);
  });
});
