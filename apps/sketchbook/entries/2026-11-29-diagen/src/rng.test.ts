import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fnv1a, fork, forkSeed, mulberry32 } from "./rng.ts";

const take = (rng: () => number, n: number) => Array.from({ length: n }, rng);

describe("mulberry32", () => {
  it("is deterministic per seed", () => {
    assert.deepEqual(take(mulberry32(42), 20), take(mulberry32(42), 20));
  });

  it("differs between seeds", () => {
    assert.notDeepEqual(take(mulberry32(1), 5), take(mulberry32(2), 5));
  });

  it("stays in [0, 1)", () => {
    for (const v of take(mulberry32(7), 10_000)) assert.ok(v >= 0 && v < 1);
  });

  it("is roughly uniform", () => {
    const vs = take(mulberry32(9), 10_000);
    const mean = vs.reduce((s, v) => s + v, 0) / vs.length;
    assert.ok(Math.abs(mean - 0.5) < 0.02, `mean ${mean}`);
  });
});

describe("fork", () => {
  it("is deterministic for the same seed and label", () => {
    assert.deepEqual(take(fork(42, "x"), 10), take(fork(42, "x"), 10));
  });

  it("differs by label", () => {
    assert.notDeepEqual(take(fork(42, "x"), 5), take(fork(42, "y"), 5));
  });

  it("differs by seed", () => {
    assert.notDeepEqual(take(fork(1, "x"), 5), take(fork(2, "x"), 5));
  });

  it("doesn't confuse seed and label boundaries", () => {
    assert.notEqual(forkSeed(1, "2:x"), forkSeed(12, ":x"));
  });

  it("nests", () => {
    const nested = forkSeed(forkSeed(42, "gen:0"), "points");
    assert.notEqual(nested, forkSeed(42, "gen:0"));
    assert.equal(nested, forkSeed(forkSeed(42, "gen:0"), "points"));
  });
});

describe("fnv1a", () => {
  it("matches the reference values", () => {
    assert.equal(fnv1a(""), 0x811c9dc5);
    assert.equal(fnv1a("a"), 0xe40c292c);
    assert.equal(fnv1a("foobar"), 0xbf9cf968);
  });
});
