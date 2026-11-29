// Contract tests over every registered rule. A new rule is covered by adding
// it to the registry.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Colour, Node, Position, Weight } from "../components.ts";
import type { Rgb } from "../components.ts";
import type { Entity } from "../ecs.ts";
import { World } from "../ecs.ts";
import { generators } from "../generators/index.ts";
import { fork } from "../rng.ts";
import { looksWritten } from "../testing.ts";
import { combinedScorer, prepareRule, rules, scoreSlots, slotScorers, strongestSlot, union } from "./index.ts";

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


/** Nodes at the given points, with an optional colour each. */
function placed(points: { x: number; y: number; colour?: Rgb }[]) {
  const world = new World();
  const nodes = points.map(({ x, y, colour }) => {
    const n = world.spawn();
    world.add(n, Node);
    world.add(n, Position, { x, y });
    if (colour) world.add(n, Colour, colour);
    return n;
  });
  return { world, nodes };
}

describe("distance", () => {
  it("scores p at distance 0 and falls off as (1 − d/max)^falloff", () => {
    const { world, nodes: [a, b, c] } = placed([{ x: 0, y: 0 }, { x: 0, y: 0 }, { x: 30, y: 40 }]);
    const score = prepareRule(world, rules.distance, { p: 0.8, maxDistance: 100, falloff: 2 });
    assert.equal(score(a, b), 0.8);
    assert.ok(Math.abs(score(a, c) - 0.8 * 0.5 ** 2) < 1e-12);
  });

  it("gives 0 at and beyond maxDistance", () => {
    const { world, nodes: [a, b, c] } = placed([{ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 300, y: 400 }]);
    const score = prepareRule(world, rules.distance, { p: 1, maxDistance: 100, falloff: 1 });
    assert.equal(score(a, b), 0);
    assert.equal(score(a, c), 0);
  });

  it("gives 0 everywhere with maxDistance 0", () => {
    const { world, nodes: [a, b] } = placed([{ x: 0, y: 0 }, { x: 0, y: 0 }]);
    assert.equal(prepareRule(world, rules.distance, { maxDistance: 0 })(a, b), 0);
  });
});

describe("k-nearest", () => {
  const degrees = (world: World, k: number, mutual: boolean) => {
    const score = prepareRule(world, rules["k-nearest"], { k, mutual });
    const nodes = world.query(Node);
    return nodes.map((a) => nodes.filter((b) => b !== a && score(a, b) === 1).length);
  };

  it("gives every node a degree of at least k", () => {
    for (const k of [1, 3, 6]) {
      for (const d of degrees(richWorld(7, 60), k, false)) assert.ok(d >= k, `degree ${d} < k = ${k}`);
    }
  });

  it("gives no node a degree above k with mutual", () => {
    for (const d of degrees(richWorld(8, 60), 3, true)) assert.ok(d <= 3, `degree ${d} > 3`);
  });

  it("connects a one-sided pair only without mutual", () => {
    // c's nearest is b, but b's nearest is a.
    const { world, nodes: [a, b, c] } = placed([{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 3, y: 0 }]);
    assert.equal(prepareRule(world, rules["k-nearest"], { k: 1, mutual: false })(b, c), 1);
    assert.equal(prepareRule(world, rules["k-nearest"], { k: 1, mutual: true })(b, c), 0);
    assert.equal(prepareRule(world, rules["k-nearest"], { k: 1, mutual: true })(a, b), 1);
  });

  it("connects nothing at k = 0", () => {
    assert.deepEqual(new Set(degrees(richWorld(9, 10), 0, false)), new Set([0]));
  });

  it("breaks distance ties toward the lower id", () => {
    const { world, nodes: [a, b, c] } = placed([{ x: 0, y: 0 }, { x: -1, y: 0 }, { x: 1, y: 0 }]);
    const score = prepareRule(world, rules["k-nearest"], { k: 1, mutual: true });
    assert.equal(score(a, b), 1);
    assert.equal(score(a, c), 0);
  });
});

describe("colour similarity", () => {
  const grey = (v: number): Rgb => ({ r: v, g: v, b: v });

  it("scores 1 within threshold and 0 beyond it with no softness", () => {
    const { world, nodes: [a, b, c] } = placed([
      { x: 0, y: 0, colour: grey(100) },
      { x: 0, y: 0, colour: grey(104) },
      { x: 0, y: 0, colour: grey(200) },
    ]);
    const score = prepareRule(world, rules["colour-similarity"], { threshold: 0.05, softness: 0 });
    assert.equal(score(a, a), 1);
    assert.equal(score(a, b), 1);
    assert.equal(score(a, c), 0);
  });

  it("ramps down linearly over softness", () => {
    const { world, nodes: [a, b] } = placed([
      { x: 0, y: 0, colour: grey(0) },
      { x: 0, y: 0, colour: grey(255) },
    ]);
    // Black to white is ΔE OK 1.
    const score = (threshold: number, softness: number) =>
      prepareRule(world, rules["colour-similarity"], { threshold, softness })(a, b);
    assert.ok(Math.abs(score(0.5, 1) - 0.5) < 1e-6);
    assert.ok(Math.abs(score(0.8, 0.4) - 0.5) < 1e-6);
    assert.equal(score(0.2, 0.4), 0);
  });

  it("scores 0 for a node without a Colour", () => {
    const { world, nodes: [a, b] } = placed([{ x: 0, y: 0, colour: grey(100) }, { x: 0, y: 0 }]);
    const score = prepareRule(world, rules["colour-similarity"], { threshold: 1 });
    assert.equal(score(a, b), 0);
    assert.equal(score(b, a), 0);
  });

  it("stops at maxDistance when it's set", () => {
    const { world, nodes: [a, b] } = placed([
      { x: 0, y: 0, colour: grey(100) },
      { x: 300, y: 0, colour: grey(100) },
    ]);
    assert.equal(prepareRule(world, rules["colour-similarity"], { maxDistance: 0 })(a, b), 1);
    assert.equal(prepareRule(world, rules["colour-similarity"], { maxDistance: 400 })(a, b), 1);
    assert.equal(prepareRule(world, rules["colour-similarity"], { maxDistance: 200 })(a, b), 0);
  });
});

describe("rule slots", () => {
  const close = (actual: number, expected: number) =>
    assert.ok(Math.abs(actual - expected) < 1e-12, `${actual} ≠ ${expected}`);

  it("combine as 1 − Π(1 − pᵢ)", () => {
    const world = richWorld(10, 4);
    const [a, b] = world.query(Node);
    const slots = [
      { id: "random-chance", params: { p: 0.5 } },
      { id: "random-chance", params: { p: 0.2 } },
      { id: "random-chance", params: { p: 0.1 } },
    ];
    close(combinedScorer(world, slots)(a, b), 1 - 0.5 * 0.8 * 0.9);
  });

  it("union every pair's scores across different rules", () => {
    const world = richWorld(11, 30);
    const slots = [
      { id: "distance", params: { maxDistance: 200 } },
      { id: "k-nearest", params: { k: 2 } },
      { id: "colour-similarity", params: { threshold: 0.2 } },
    ];
    const alone = slots.map((s) => prepareRule(world, rules[s.id], s.params));
    const together = combinedScorer(world, slots);
    for (const [a, b] of pairs(world.query(Node))) {
      close(together(a, b), 1 - alone.reduce((miss, s) => miss * (1 - s(a, b)), 1));
    }
  });

  it("give one rule's own scores when only that slot is used", () => {
    const world = richWorld(12, 30);
    for (const [id, rule] of Object.entries(rules)) {
      const alone = prepareRule(world, rule);
      const slotted = combinedScorer(world, [{ id, params: {} }]);
      for (const [a, b] of pairs(world.query(Node))) assert.equal(slotted(a, b), alone(a, b), id);
    }
  });

  it("skip a slot that's switched off", () => {
    const world = richWorld(13, 4);
    const [a, b] = world.query(Node);
    const score = combinedScorer(world, [
      { id: "random-chance", params: { p: 0.9 }, enabled: false },
      { id: "random-chance", params: { p: 0.3 } },
    ]);
    assert.equal(score(a, b), 0.3);
    assert.equal(combinedScorer(world, [{ id: "random-chance", params: {}, enabled: false }])(a, b), 0);
  });

  it("keep their numbers when an earlier slot is switched off", () => {
    const world = richWorld(14, 4);
    const prepared = slotScorers(world, [
      { id: "random-chance", params: {}, enabled: false },
      { id: "random-chance", params: {} },
      { id: "random-chance", params: {}, enabled: true },
    ]);
    assert.deepEqual(prepared.map((s) => s.slot), [1, 2]);
  });

  it("don't check the rule of a slot that's switched off", () => {
    assert.deepEqual(slotScorers(new World(), [{ id: "nope", params: {}, enabled: false }]), []);
  });
});

describe("strongestSlot", () => {
  const constant = (slot: number, p: number) => ({ slot, score: (_a: Entity, _b: Entity) => p });

  it("names the slot with the highest score", () => {
    assert.equal(strongestSlot([constant(0, 0.1), constant(2, 0.6), constant(3, 0.4)], 1, 2), 2);
  });

  it("breaks ties toward the lower slot", () => {
    assert.equal(strongestSlot([constant(1, 0.5), constant(2, 0.5)], 1, 2), 1);
  });

  it("is -1 with no slots", () => {
    assert.equal(strongestSlot([], 1, 2), -1);
  });
});

describe("scoreSlots", () => {
  it("agrees with union() and strongestSlot(), calling each scorer once", () => {
    const world = richWorld(15, 20);
    const slots = slotScorers(world, [
      { id: "distance", params: { maxDistance: 200 } },
      { id: "k-nearest", params: { k: 2 } },
    ]);
    let calls = 0;
    const counted = slots.map((s) => ({ slot: s.slot, score: (a: Entity, b: Entity) => (calls++, s.score(a, b)) }));
    const together = union(slots.map((s) => s.score));
    for (const [a, b] of pairs(world.query(Node))) {
      calls = 0;
      assert.deepEqual(scoreSlots(counted, a, b), { score: together(a, b), strongest: strongestSlot(slots, a, b) });
      assert.equal(calls, slots.length);
    }
    assert.deepEqual(scoreSlots([], 1, 2), { score: 0, strongest: -1 });
  });
});
