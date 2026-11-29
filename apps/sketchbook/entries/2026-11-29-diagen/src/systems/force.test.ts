import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Connector, Node, Pinned, Position, Velocity, Weight } from "../components.ts";
import { TICK } from "../clock.ts";
import { World } from "../ecs.ts";
import { connect } from "../graph.ts";
import { fork } from "../rng.ts";
import type { ForceParams } from "./force.ts";
import { energy, force, forceDefaults } from "./force.ts";

const bounds = { width: 600, height: 400 };
const ctx = { rng: fork(1, "tick"), bounds, rules: [] };

function node(w: World, x: number, y: number) {
  const n = w.spawn();
  w.add(n, Node);
  w.add(n, Position, { x, y });
  return n;
}

/** A random graph: `count` nodes and a ring of connectors plus a few chords. */
function graph(count: number, seed = 7) {
  const w = new World();
  const rng = fork(seed, "test");
  const nodes = Array.from({ length: count }, () => node(w, rng() * bounds.width, rng() * bounds.height));
  nodes.forEach((n, i) => connect(w, n, nodes[(i + 1) % count]));
  for (let i = 0; i < count; i += 3) connect(w, nodes[i], nodes[(i + 7) % count]);
  return { w, nodes };
}

const run = (w: World, ticks: number, p: ForceParams = forceDefaults) => {
  for (let t = 0; t < ticks; t++) force.step(w, p, TICK, ctx);
};

const distance = (w: World, a: number, b: number) => {
  const p = w.get(a, Position)!;
  const q = w.get(b, Position)!;
  return Math.hypot(p.x - q.x, p.y - q.y);
};

describe("force", () => {
  it("gives the same positions from the same start", () => {
    const a = graph(80).w;
    const b = graph(80).w;
    run(a, 200);
    run(b, 200);
    const positions = (w: World) => w.query(Node).map((n) => w.get(n, Position));
    assert.deepEqual(positions(a), positions(b));
  });

  it("loses energy under damping", () => {
    const { w } = graph(60);
    let before = energy(w, forceDefaults, bounds);
    for (let window = 0; window < 6; window++) {
      run(w, 50);
      const after = energy(w, forceDefaults, bounds);
      assert.ok(after < before, `window ${window}: ${after} ≥ ${before}`);
      before = after;
    }
  });

  it("settles: the nodes slow right down", () => {
    const { w } = graph(40);
    const fastest = () =>
      Math.max(...w.query(Node).map((n) => {
        const v = w.get(n, Velocity)!;
        return Math.hypot(v.x, v.y);
      }));
    run(w, 30);
    const early = fastest();
    run(w, 1500);
    assert.ok(fastest() < early / 20, `${fastest()} px/s, against ${early} early on`);
  });

  it("never moves a pinned node, though it still pushes and pulls", () => {
    const { w, nodes } = graph(30);
    const pinned = nodes[0];
    w.add(pinned, Pinned);
    const at = { ...w.get(pinned, Position)! };
    const neighbourAt = { ...w.get(nodes[1], Position)! };
    run(w, 100);
    assert.deepEqual(w.get(pinned, Position), at);
    assert.equal(w.has(pinned, Velocity), false);
    assert.notDeepEqual(w.get(nodes[1], Position), neighbourAt);
  });

  it("pulls a connected pair toward the spring length", () => {
    const w = new World();
    const a = node(w, 100, 200);
    const b = node(w, 500, 200);
    connect(w, a, b);
    const p = { ...forceDefaults, repulsion: 0, centrePull: 0 };
    run(w, 600, p);
    assert.ok(Math.abs(distance(w, a, b) - p.springLength) < 1, `${distance(w, a, b)}`);
  });

  it("makes a weak connector longer than a strong one", () => {
    const p = { ...forceDefaults, repulsion: 0, centrePull: 0 };
    const settled = (weight?: number) => {
      const w = new World();
      const a = node(w, 100, 200);
      const b = node(w, 300, 200);
      const c = connect(w, a, b);
      if (weight !== undefined) w.add(c, Weight, { value: weight });
      run(w, 1200, p);
      return distance(w, a, b);
    };
    assert.ok(Math.abs(settled() - settled(1)) < 1e-9, "no Weight acts as Weight 1");
    assert.ok(settled(0.5) > settled(1) + 10);
  });

  it("pushes unconnected nodes apart, and keeps them in bounds", () => {
    const w = new World();
    const a = node(w, 299, 200);
    const b = node(w, 301, 200);
    run(w, 300, { ...forceDefaults, centrePull: 0 });
    assert.ok(distance(w, a, b) > 50);
    for (const n of [a, b]) {
      const { x, y } = w.get(n, Position)!;
      assert.ok(x >= 0 && x <= bounds.width && y >= 0 && y <= bounds.height);
    }
  });

  it("stays finite with nodes on top of each other", () => {
    const w = new World();
    const a = node(w, 300, 200);
    const b = node(w, 300, 200);
    const c = node(w, 300.001, 200);
    connect(w, a, c);
    run(w, 60);
    for (const n of [a, b, c]) {
      const { x, y } = w.get(n, Position)!;
      assert.ok(Number.isFinite(x) && Number.isFinite(y));
    }
  });

  it("ignores a connector whose node has no position", () => {
    const w = new World();
    const a = node(w, 100, 100);
    const b = w.spawn();
    w.add(b, Node);
    connect(w, a, b);
    assert.equal(w.query(Connector).length, 1);
    run(w, 10);
    assert.ok(Number.isFinite(w.get(a, Position)!.x));
  });
});
