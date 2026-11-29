import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { fitContain, luminance, pixel, pixelAt } from "./image.ts";
import { makeImage } from "./testing.ts";

describe("fitContain", () => {
  it("fits a wide image to the width, centred down", () => {
    const image = makeImage(40, 10, () => [0, 0, 0]);
    assert.deepEqual(fitContain(image, { width: 400, height: 300 }), { x: 0, y: 100, width: 400, height: 100 });
  });

  it("fits a tall image to the height, centred across", () => {
    const image = makeImage(10, 20, () => [0, 0, 0]);
    assert.deepEqual(fitContain(image, { width: 400, height: 300 }), { x: 125, y: 0, width: 150, height: 300 });
  });

  it("scales a small image up", () => {
    const image = makeImage(2, 1, () => [0, 0, 0]);
    assert.deepEqual(fitContain(image, { width: 600, height: 300 }), { x: 0, y: 0, width: 600, height: 300 });
  });
});

describe("pixelAt", () => {
  it("finds the pixel under a point, and clamps the far edge", () => {
    const image = makeImage(4, 2, () => [0, 0, 0]);
    assert.deepEqual(pixelAt(image, 0, 0), { px: 0, py: 0 });
    assert.deepEqual(pixelAt(image, 0.3, 0.6), { px: 1, py: 1 });
    assert.deepEqual(pixelAt(image, 1, 1), { px: 3, py: 1 });
  });

  it("reads the pixel's colour and alpha", () => {
    const image = makeImage(3, 2, (px, py) => [px, py, 7, 200]);
    assert.deepEqual(pixel(image, 2, 1), { r: 2, g: 1, b: 7, a: 200 });
  });
});

describe("luminance", () => {
  it("is 0 for black and 1 for white, and weighs green most", () => {
    assert.equal(luminance({ r: 0, g: 0, b: 0 }), 0);
    assert.ok(Math.abs(luminance({ r: 255, g: 255, b: 255 }) - 1) < 1e-9);
    assert.ok(luminance({ r: 0, g: 255, b: 0 }) > luminance({ r: 255, g: 0, b: 0 }));
    assert.ok(luminance({ r: 255, g: 0, b: 0 }) > luminance({ r: 0, g: 0, b: 255 }));
  });
});
