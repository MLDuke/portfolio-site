import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { MAX_TICKS_PER_FRAME, TICK, ticksFor } from "./clock.ts";

describe("ticksFor", () => {
  it("runs one tick for a frame of one tick", () => {
    assert.equal(ticksFor(0, TICK).ticks, 1);
  });

  it("carries a part tick over to the next frame", () => {
    const first = ticksFor(0, TICK / 2);
    assert.equal(first.ticks, 0);
    assert.equal(ticksFor(first.carry, TICK / 2).ticks, 1);
  });

  it("keeps step with the clock over many uneven frames", () => {
    let carry = 0;
    let ticks = 0;
    const frames = [0.007, 0.019, 0.016, 0.021, 0.012, 0.0167, 0.03];
    for (let i = 0; i < 60; i++) {
      const r = ticksFor(carry, frames[i % frames.length]);
      carry = r.carry;
      ticks += r.ticks;
    }
    const elapsed = frames.reduce((s, f) => s + f, 0) * (60 / frames.length);
    assert.ok(Math.abs(ticks - elapsed / TICK) < 1, `${ticks} ticks for ${elapsed / TICK}`);
  });

  it("runs at most four ticks a frame and drops the rest", () => {
    assert.equal(MAX_TICKS_PER_FRAME, 4);
    assert.deepEqual(ticksFor(0, 1), { ticks: 4, carry: 0 });
    assert.deepEqual(ticksFor(TICK * 0.9, TICK * 10), { ticks: 4, carry: 0 });
  });

  it("ignores a negative frame", () => {
    assert.deepEqual(ticksFor(0, -1), { ticks: 0, carry: 0 });
  });
});
