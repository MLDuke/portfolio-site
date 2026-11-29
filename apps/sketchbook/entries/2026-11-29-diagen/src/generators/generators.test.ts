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

describe("poisson-disk", () => {
  for (const minDistance of [20, 40, 90]) {
    it(`keeps every pair at least ${minDistance} apart, in bounds`, () => {
      const world = new World();
      generators["poisson-disk"].run(world, { minDistance }, { rng: fork(2, "gen:0"), bounds });
      const ps = world.query(Node).map((n) => world.get(n, Position)!);
      assert.ok(ps.length > 1);
      for (const { x, y } of ps) assert.ok(x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height);
      for (let i = 0; i < ps.length; i++) {
        for (let j = i + 1; j < ps.length; j++) {
          const d = Math.hypot(ps[i].x - ps[j].x, ps[i].y - ps[j].y);
          assert.ok(d >= minDistance, `nodes ${i} and ${j} are ${d} apart`);
        }
      }
    });
  }

  it("fills the bounds rather than stopping early", () => {
    // A maximal Poisson disk set leaves no gap that could hold another point:
    // every spot in the bounds is within 2r of some point.
    const minDistance = 40;
    const world = new World();
    generators["poisson-disk"].run(world, { minDistance }, { rng: fork(4, "gen:0"), bounds });
    const ps = world.query(Node).map((n) => world.get(n, Position)!);
    for (let y = 0; y <= bounds.height; y += 20) {
      for (let x = 0; x <= bounds.width; x += 20) {
        const near = ps.some((p) => Math.hypot(p.x - x, p.y - y) < 2 * minDistance);
        assert.ok(near, `gap at ${x}, ${y}`);
      }
    }
  });
});

describe("jittered-grid", () => {
  it("places exactly cols × rows nodes", () => {
    for (const [cols, rows] of [[1, 1], [12, 8], [7, 3]]) {
      const world = new World();
      generators["jittered-grid"].run(world, { cols, rows, jitter: 0.5 }, { rng: fork(1, "gen:0"), bounds });
      assert.equal(world.query(Node).length, cols * rows);
    }
  });

  it("is a regular grid at jitter 0, and stays in its cells at jitter 1", () => {
    const cols = 4;
    const rows = 2;
    const cw = bounds.width / cols;
    const ch = bounds.height / rows;
    for (const jitter of [0, 1]) {
      const world = new World();
      generators["jittered-grid"].run(world, { cols, rows, jitter }, { rng: fork(1, "gen:0"), bounds });
      world.query(Node).forEach((n, i) => {
        const { x, y } = world.get(n, Position)!;
        const col = i % cols;
        const row = Math.floor(i / cols);
        if (jitter === 0) {
          assert.deepEqual({ x, y }, { x: (col + 0.5) * cw, y: (row + 0.5) * ch });
        } else {
          assert.ok(x >= col * cw && x <= (col + 1) * cw && y >= row * ch && y <= (row + 1) * ch);
        }
      });
    }
  });
});
