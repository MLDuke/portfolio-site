import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { defineComponent, defineTag, World } from "./ecs.ts";

const A = defineComponent<{ n: number }>("A");
const B = defineComponent<string>("B");
const T = defineTag("T");

describe("entities", () => {
  it("spawns distinct, live ids", () => {
    const w = new World();
    const a = w.spawn();
    const b = w.spawn();
    assert.notEqual(a, b);
    assert.ok(w.isAlive(a) && w.isAlive(b));
    assert.equal(w.size, 2);
  });

  it("never reuses an id after despawn", () => {
    const w = new World();
    const a = w.spawn();
    w.despawn(a);
    assert.notEqual(w.spawn(), a);
  });

  it("despawn clears every component and is idempotent", () => {
    const w = new World();
    const e = w.spawn();
    w.add(e, A, { n: 1 });
    w.add(e, B, "x");
    w.add(e, T);
    w.despawn(e);
    w.despawn(e);
    assert.equal(w.isAlive(e), false);
    assert.equal(w.get(e, A), undefined);
    assert.equal(w.has(e, B), false);
    assert.equal(w.has(e, T), false);
    assert.deepEqual(w.query(A), []);
    assert.equal(w.size, 0);
  });
});

describe("components", () => {
  it("adds, gets, replaces and removes", () => {
    const w = new World();
    const e = w.spawn();
    w.add(e, A, { n: 1 });
    assert.deepEqual(w.get(e, A), { n: 1 });
    w.add(e, A, { n: 2 });
    assert.deepEqual(w.get(e, A), { n: 2 });
    w.remove(e, A);
    assert.equal(w.has(e, A), false);
    assert.equal(w.get(e, A), undefined);
  });

  it("stores values by reference, so in-place edits stick", () => {
    const w = new World();
    const e = w.spawn();
    w.add(e, A, { n: 1 });
    w.get(e, A)!.n = 5;
    assert.equal(w.get(e, A)!.n, 5);
  });

  it("tags need no value", () => {
    const w = new World();
    const e = w.spawn();
    w.add(e, T);
    assert.equal(w.has(e, T), true);
    assert.equal(w.get(e, T), true);
  });

  it("keys components by token, not name", () => {
    const w = new World();
    const e = w.spawn();
    const Same = defineComponent<{ n: number }>("A");
    w.add(e, A, { n: 1 });
    assert.equal(w.has(e, Same), false);
  });

  it("refuses to add to a dead entity", () => {
    const w = new World();
    const e = w.spawn();
    w.despawn(e);
    assert.throws(() => w.add(e, T), /not alive/);
  });
});

describe("query", () => {
  function fixture() {
    const w = new World();
    const [e1, e2, e3, e4] = [w.spawn(), w.spawn(), w.spawn(), w.spawn()];
    w.add(e1, A, { n: 1 });
    w.add(e2, A, { n: 2 });
    w.add(e3, A, { n: 3 });
    w.add(e2, B, "two");
    w.add(e3, B, "three");
    w.add(e4, B, "four");
    w.add(e3, T);
    return { w, e1, e2, e3, e4 };
  }

  it("matches entities with all the given components", () => {
    const { w, e1, e2, e3, e4 } = fixture();
    assert.deepEqual(w.query(A), [e1, e2, e3]);
    assert.deepEqual(w.query(A, B), [e2, e3]);
    assert.deepEqual(w.query(B, A), [e2, e3]);
    assert.deepEqual(w.query(A, B, T), [e3]);
    assert.deepEqual(w.query(), [e1, e2, e3, e4]);
  });

  it("is empty for a component nobody has", () => {
    const { w } = fixture();
    assert.deepEqual(w.query(A, defineTag("Unused")), []);
  });

  it("returns ascending ids regardless of insertion order", () => {
    const w = new World();
    const [a, b, c] = [w.spawn(), w.spawn(), w.spawn()];
    w.add(c, T);
    w.add(a, T);
    w.add(b, T);
    assert.deepEqual(w.query(T), [a, b, c]);
  });

  it("returns a snapshot that's safe to mutate the world over", () => {
    const { w, e1, e2, e3 } = fixture();
    const seen = [];
    for (const e of w.query(A)) {
      seen.push(e);
      w.despawn(e);
      w.add(w.spawn(), A, { n: 0 });
    }
    assert.deepEqual(seen, [e1, e2, e3]);
    assert.equal(w.query(A).length, 3);
  });
});
