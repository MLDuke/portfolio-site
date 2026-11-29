// Contract tests over every registered generator. A new generator is covered
// by adding it to the registry.

import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Colour, Label, Node, Position, Weight } from "../components.ts";
import { World } from "../ecs.ts";
import { fitContain, pixel, pixelAt } from "../image.ts";
import type { ImageSource } from "../image.ts";
import { fork } from "../rng.ts";
import { dataSnapshot, gradientImage, looksWritten, makeImage } from "../testing.ts";
import { IMAGE_GENERATORS, generators } from "./index.ts";
import { paramsFor, points } from "./points.ts";

const bounds = { width: 640, height: 400 };

// Every generator gets an image; the ones that don't read it ignore it.
function run(id: string, seed: number) {
  const gen = generators[id];
  const world = new World();
  gen.run(world, gen.defaults, { rng: fork(seed, "gen:0"), bounds, image: gradientImage });
  return world;
}

function runWith(id: string, params: Record<string, unknown>, image: ImageSource | undefined, seed = 1, b = bounds) {
  const gen = generators[id];
  const world = new World();
  gen.run(world, { ...gen.defaults, ...params }, { rng: fork(seed, "gen:0"), bounds: b, image });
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

describe("points", () => {
  const area = { width: 500, height: 120 };

  it("gives about count points for every layout", () => {
    for (const count of [50, 300, 1000]) {
      assert.equal(points("random", paramsFor("random", count, area), area, fork(1, "p")).length, count);
      const grid = points("grid", paramsFor("grid", count, area), area, fork(1, "p")).length;
      assert.ok(Math.abs(grid - count) / count < 0.15, `grid gave ${grid} for ${count}`);
      const poisson = points("poisson", paramsFor("poisson", count, area), area, fork(1, "p")).length;
      assert.ok(Math.abs(poisson - count) / count < 0.25, `poisson gave ${poisson} for ${count}`);
    }
  });

  it("gives no points for a count of 0", () => {
    for (const layout of ["random", "grid"] as const) {
      assert.equal(points(layout, paramsFor(layout, 0, area), area, fork(1, "p")).length, 0);
    }
  });
});

describe("image generators", () => {
  it("place nothing without an image", () => {
    for (const id of IMAGE_GENERATORS) assert.equal(runWith(id, {}, undefined).query(Node).length, 0);
  });

  it("keep every node inside the fitted image", () => {
    const rect = fitContain(gradientImage, bounds);
    for (const id of IMAGE_GENERATORS) {
      const world = run(id, 2);
      for (const n of world.query(Node)) {
        const { x, y } = world.get(n, Position)!;
        assert.ok(x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height, `${id}: ${x}, ${y}`);
      }
    }
  });
});

describe("image-pixels", () => {
  it("gives each node the colour of the pixel under it, in every layout", () => {
    const rect = fitContain(gradientImage, bounds);
    for (const layout of ["random", "poisson", "grid"]) {
      const world = runWith("image-pixels", { layout, count: 400, luminance: 0 }, gradientImage);
      const nodes = world.query(Node);
      assert.ok(nodes.length > 100, `${layout} placed ${nodes.length}`);
      for (const n of nodes) {
        const { x, y } = world.get(n, Position)!;
        const { px, py } = pixelAt(gradientImage, (x - rect.x) / rect.width, (y - rect.y) / rect.height);
        const { a: _, ...rgb } = pixel(gradientImage, px, py);
        assert.deepEqual(world.get(n, Colour), rgb, `${layout}: node at ${x}, ${y}`);
      }
    }
  });

  it("places exactly count nodes at random when nothing is skipped", () => {
    const world = runWith("image-pixels", { layout: "random", count: 321, luminance: 0 }, gradientImage);
    assert.equal(world.query(Node).length, 321);
  });

  it("skips pixels darker than the luminance cutoff", () => {
    // Left half black, right half white; the image fills the bounds exactly.
    const image = makeImage(20, 10, (px) => (px < 10 ? [0, 0, 0] : [255, 255, 255]));
    const b = { width: 200, height: 100 };
    const all = runWith("image-pixels", { layout: "random", count: 300, luminance: 0 }, image, 1, b);
    const xs = all.query(Node).map((n) => all.get(n, Position)!.x);
    assert.equal(xs.length, 300);
    assert.ok(xs.some((x) => x < 100) && xs.some((x) => x >= 100));

    const cut = runWith("image-pixels", { layout: "random", count: 300, luminance: 0.5 }, image, 1, b);
    const kept = cut.query(Node).map((n) => cut.get(n, Position)!.x);
    assert.ok(kept.length > 100 && kept.length < 300, `kept ${kept.length}`);
    assert.ok(kept.every((x) => x >= 100), "a node sits on a black pixel");
  });

  it("skips see-through pixels", () => {
    const image = makeImage(20, 10, (px) => (px < 10 ? [255, 255, 255, 0] : [255, 255, 255, 255]));
    const world = runWith("image-pixels", { layout: "random", count: 200, luminance: 0 }, image, 1, {
      width: 200,
      height: 100,
    });
    assert.ok(world.query(Node).length > 0);
    for (const n of world.query(Node)) assert.ok(world.get(n, Position)!.x >= 100);
  });
});

describe("image-palette", () => {
  // 30 columns of red, then 10 of blue: three quarters red. Its pixels'
  // centres average x = 15 (red) and 35 (blue) pixels from the left.
  const twoColour = makeImage(40, 20, (px) => (px < 30 ? [255, 0, 0] : [0, 0, 255]));

  function palette(image: ImageSource, params: Record<string, unknown>, b = { width: 400, height: 200 }, seed = 1) {
    const world = runWith("image-palette", params, image, seed, b);
    return world.query(Node).map((n) => ({
      colour: world.get(n, Colour)!,
      share: world.get(n, Weight)!.value,
      at: world.get(n, Position)!,
      label: world.get(n, Label)!.text,
    }));
  }

  it("finds the two colours of a two-colour image, with their shares and positions", () => {
    for (const k of [2, 8]) {
      const nodes = palette(twoColour, { k });
      assert.equal(nodes.length, 2, `k = ${k}`);
      const [red, blue] = nodes;
      assert.deepEqual(red.colour, { r: 255, g: 0, b: 0 });
      assert.deepEqual(blue.colour, { r: 0, g: 0, b: 255 });
      assert.equal(red.label, "#ff0000");
      assert.equal(blue.label, "#0000ff");
      assert.equal(red.share, 0.75);
      assert.equal(blue.share, 0.25);
      // The image fills 400 × 200 exactly: 10 px a pixel.
      assert.deepEqual(red.at, { x: 150, y: 100 });
      assert.deepEqual(blue.at, { x: 350, y: 100 });
    }
  });

  it("places each colour where it lives in the fitted image", () => {
    // In a 400 × 400 stage the 2:1 image is 400 × 200, centred: 100 px down.
    const [red, blue] = palette(twoColour, { k: 2 }, { width: 400, height: 400 });
    assert.deepEqual(red.at, { x: 150, y: 200 });
    assert.deepEqual(blue.at, { x: 350, y: 200 });
  });

  it("samples a large image down and still gets the shares about right", () => {
    // 400 × 200 is 80,000 pixels: more than the clustering looks at.
    const big = makeImage(400, 200, (px) => (px < 300 ? [255, 0, 0] : [0, 0, 255]));
    const [red, blue] = palette(big, { k: 2 });
    assert.ok(Math.abs(red.share - 0.75) < 0.01, `red share ${red.share}`);
    assert.ok(Math.abs(red.at.x - 150) < 2 && Math.abs(blue.at.x - 350) < 2, `${red.at.x}, ${blue.at.x}`);
  });

  it("gives k colours, largest share first, sharing the whole image", () => {
    for (const k of [1, 5, 12]) {
      const nodes = palette(gradientImage, { k });
      assert.equal(nodes.length, k);
      const total = nodes.reduce((sum, n) => sum + n.share, 0);
      assert.ok(Math.abs(total - 1) < 1e-9);
      for (let i = 1; i < nodes.length; i++) assert.ok(nodes[i - 1].share >= nodes[i].share);
    }
  });

  it("is the same for the same seed", () => {
    assert.deepEqual(palette(gradientImage, { k: 10 }, undefined, 5), palette(gradientImage, { k: 10 }, undefined, 5));
  });

  it("leaves see-through pixels out of the shares", () => {
    const image = makeImage(40, 20, (px) => (px < 20 ? [0, 0, 0, 0] : px < 30 ? [255, 0, 0] : [0, 0, 255]));
    const [a, b] = palette(image, { k: 4 });
    assert.equal(a.share, 0.5);
    assert.equal(b.share, 0.5);
  });
});
