// Contract tests over every registered rule. A new rule is covered by adding
// it to the registry.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Colour, Node, Weight } from "../components.ts";
import { World } from "../ecs.ts";
import { generators } from "../generators/index.ts";
import { fork } from "../rng.ts";
import { looksWritten } from "../testing.ts";
import { combinedScorer, prepareRule, rules } from "./index.ts";

/** Nodes with every data component a rule might read, filled in from the seed. */
function richWorld(seed: number, count = 40) {
  const world = new World();
  generators.scatter.run(world, { count }, { rng: fork(seed, "gen:0"), bounds: { width: 500, height: 300 } });
  const rng = fork(seed, "data");
  for (const n of world.query(Node)) {
    world.add(n, Colour, { r: Math.floor(rng() * 256), g: Math.floor(rng() * 256), b: Math.floor(rng() * 256) });
    world.add(n, Weight, { value: rng() });
  }
  return world;
}

function pairs<T>(xs: T[]): [T, T][] {
  const out: [T, T][] = [];
  for (let i = 0; i < xs.length; i++) for (let j = i + 1; j < xs.length; j++) out.push([xs[i], xs[j]]);
  return out;
}

for (const [id, rule] of Object.entries(rules)) {
  describe(`rule ${id}`, () => {
    it("scores every pair in [0, 1]", () => {
      const world = richWorld(1);
      const score = prepareRule(world, rule);
      for (const [a, b] of pairs(world.query(Node))) {
        const s = score(a, b);
        assert.ok(s >= 0 && s <= 1, `score(${a}, ${b}) = ${s}`);
      }
    });

    it("is symmetric", () => {
      const world = richWorld(2);
      const score = prepareRule(world, rule);
      for (const [a, b] of pairs(world.query(Node))) assert.equal(score(a, b), score(b, a));
    });

    it("scores 0 for nodes it can't judge", () => {
      for (const needed of rule.needs) {
        const world = richWorld(3);
        const nodes = world.query(Node);
        const blind = nodes[0];
        world.remove(blind, needed);
        const score = prepareRule(world, rule);
        for (const other of nodes.slice(1)) {
          assert.equal(score(blind, other), 0, `missing ${needed.name}`);
          assert.equal(score(other, blind), 0, `missing ${needed.name}`);
        }
      }
    });

    it("writes no look component", () => {
      const world = richWorld(4);
      const score = prepareRule(world, rule);
      for (const [a, b] of pairs(world.query(Node))) score(a, b);
      assert.deepEqual(looksWritten(world), []);
    });
  });
}

describe("random chance", () => {
  it("scores p for every pair, clamped to [0, 1]", () => {
    const world = richWorld(5, 4);
    const [a, b] = world.query(Node);
    assert.equal(prepareRule(world, rules["random-chance"], { p: 0.3 })(a, b), 0.3);
    assert.equal(prepareRule(world, rules["random-chance"], { p: 2 })(a, b), 1);
    assert.equal(prepareRule(world, rules["random-chance"], { p: -1 })(a, b), 0);
  });
});

describe("combinedScorer", () => {
  it("gives a single rule's own score", () => {
    const world = richWorld(6, 4);
    const [a, b] = world.query(Node);
    assert.equal(combinedScorer(world, [{ id: "random-chance", params: { p: 0.25 } }])(a, b), 0.25);
  });

  it("scores 0 with no rules", () => {
    const world = richWorld(6, 4);
    const [a, b] = world.query(Node);
    assert.equal(combinedScorer(world, [])(a, b), 0);
  });

  it("rejects an unknown rule", () => {
    assert.throws(() => combinedScorer(new World(), [{ id: "nope", params: {} }]), /no rule "nope"/);
  });
});

