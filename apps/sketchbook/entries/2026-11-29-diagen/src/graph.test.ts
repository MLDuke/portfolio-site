import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Connector, Node, Position } from "./components.ts";
import { World } from "./ecs.ts";
import { connect, connectorBetween, connectorsOf, disconnect, pairKey, removeNode } from "./graph.ts";

function nodes(w: World, n: number) {
  return Array.from({ length: n }, (_, i) => {
    const e = w.spawn();
    w.add(e, Node);
    w.add(e, Position, { x: i, y: 0 });
    return e;
  });
}

describe("pairKey", () => {
  it("ignores order", () => {
    assert.equal(pairKey(3, 7), pairKey(7, 3));
    assert.notEqual(pairKey(1, 23), pairKey(12, 3));
  });
});

describe("connect", () => {
  it("makes a connector entity that points at both nodes", () => {
    const w = new World();
    const [a, b] = nodes(w, 2);
    const c = connect(w, a, b);
    assert.deepEqual(w.get(c, Connector), { from: a, to: b });
    assert.deepEqual(w.query(Connector), [c]);
    assert.equal(connectorBetween(w, a, b), c);
    assert.equal(connectorBetween(w, b, a), c);
  });

  it("makes one connector for (a, b) and (b, a)", () => {
    const w = new World();
    const [a, b] = nodes(w, 2);
    const c1 = connect(w, a, b);
    const c2 = connect(w, b, a);
    const c3 = connect(w, a, b);
    assert.equal(c1, c2);
    assert.equal(c1, c3);
    assert.equal(w.query(Connector).length, 1);
  });

  it("rejects self-loops and non-nodes", () => {
    const w = new World();
    const [a] = nodes(w, 1);
    const plain = w.spawn();
    assert.throws(() => connect(w, a, a), /itself/);
    assert.throws(() => connect(w, a, plain), /not a live node/);
    assert.throws(() => connect(w, a, 999), /not a live node/);
  });

  it("keeps worlds separate", () => {
    const w1 = new World();
    const w2 = new World();
    const [a, b] = nodes(w1, 2);
    nodes(w2, 2);
    connect(w1, a, b);
    assert.equal(connectorBetween(w2, a, b), undefined);
  });
});

describe("disconnect", () => {
  it("removes the connector and frees the pair", () => {
    const w = new World();
    const [a, b] = nodes(w, 2);
    const c = connect(w, a, b);
    disconnect(w, c);
    assert.equal(w.isAlive(c), false);
    assert.equal(connectorBetween(w, a, b), undefined);
    assert.deepEqual(connectorsOf(w, a), []);
    assert.notEqual(connect(w, a, b), c);
  });

  it("is a no-op on a gone connector or a node", () => {
    const w = new World();
    const [a, b] = nodes(w, 2);
    const c = connect(w, a, b);
    disconnect(w, c);
    disconnect(w, c);
    disconnect(w, a);
    assert.ok(w.isAlive(a));
  });

  it("copes with a connector despawned directly", () => {
    const w = new World();
    const [a, b] = nodes(w, 2);
    const c = connect(w, a, b);
    w.despawn(c);
    assert.equal(connectorBetween(w, a, b), undefined);
    assert.deepEqual(connectorsOf(w, a), []);
    const fresh = connect(w, a, b);
    assert.notEqual(fresh, c);
    assert.deepEqual(connectorsOf(w, b), [fresh]);
  });
});

describe("removeNode", () => {
  it("removes the node and its connectors, and leaves the rest", () => {
    const w = new World();
    const [a, b, c, d] = nodes(w, 4);
    const ab = connect(w, a, b);
    const ac = connect(w, c, a);
    const bc = connect(w, b, c);
    const cd = connect(w, c, d);
    assert.deepEqual(connectorsOf(w, a), [ab, ac]);

    removeNode(w, a);

    assert.equal(w.isAlive(a), false);
    assert.equal(w.isAlive(ab), false);
    assert.equal(w.isAlive(ac), false);
    assert.deepEqual(w.query(Connector), [bc, cd]);
    assert.deepEqual(connectorsOf(w, b), [bc]);
    assert.deepEqual(connectorsOf(w, c), [bc, cd]);
    assert.deepEqual(w.query(Node), [b, c, d]);
  });
});
