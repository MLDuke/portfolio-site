import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  hexToRgb,
  linearToSrgb,
  oklabDistance,
  oklabToRgb,
  rgbToHex,
  rgbToOklab,
  srgbToLinear,
} from "./colour.ts";

const close = (actual: number, expected: number, eps = 1e-4) =>
  assert.ok(Math.abs(actual - expected) < eps, `${actual} is not within ${eps} of ${expected}`);

describe("sRGB transfer", () => {
  it("round-trips every 8-bit level", () => {
    for (let i = 0; i <= 255; i++) close(linearToSrgb(srgbToLinear(i / 255)) * 255, i, 1e-6);
  });

  it("is linear near black and curved above", () => {
    close(srgbToLinear(0.04), 0.04 / 12.92, 1e-12);
    close(srgbToLinear(0.5), 0.214041, 1e-6);
  });
});

describe("rgbToOklab", () => {
  // Reference values from Ottosson's post, and from culori.
  it("matches known colours", () => {
    const cases: [string, [number, number, number]][] = [
      ["#ffffff", [1, 0, 0]],
      ["#000000", [0, 0, 0]],
      ["#ff0000", [0.627955, 0.224863, 0.125846]],
      ["#00ff00", [0.86644, -0.233888, 0.179498]],
      ["#0000ff", [0.452014, -0.032457, -0.311528]],
    ];
    for (const [hex, [L, a, b]] of cases) {
      const lab = rgbToOklab(hexToRgb(hex));
      close(lab.L, L);
      close(lab.a, a);
      close(lab.b, b);
    }
  });

  it("gives greys no hue", () => {
    for (const v of [17, 128, 200]) {
      const { a, b } = rgbToOklab({ r: v, g: v, b: v });
      close(a, 0);
      close(b, 0);
    }
  });
});

describe("oklabToRgb", () => {
  it("round-trips sRGB", () => {
    for (let r = 0; r <= 255; r += 51)
      for (let g = 0; g <= 255; g += 51)
        for (let b = 0; b <= 255; b += 51) assert.deepEqual(oklabToRgb(rgbToOklab({ r, g, b })), { r, g, b });
  });

  it("clamps colours outside the sRGB gamut", () => {
    const { r, g, b } = oklabToRgb({ L: 0.9, a: 0.4, b: 0.4 });
    for (const c of [r, g, b]) assert.ok(c >= 0 && c <= 255);
  });
});

describe("oklabDistance", () => {
  it("is 0 for the same colour and 1 from black to white", () => {
    const red = rgbToOklab(hexToRgb("#f00"));
    assert.equal(oklabDistance(red, red), 0);
    close(oklabDistance(rgbToOklab(hexToRgb("#000")), rgbToOklab(hexToRgb("#fff"))), 1);
  });

  it("is symmetric", () => {
    const x = rgbToOklab(hexToRgb("#336699"));
    const y = rgbToOklab(hexToRgb("#cc9933"));
    assert.equal(oklabDistance(x, y), oklabDistance(y, x));
  });
});

describe("hex", () => {
  it("reads long and short forms, with or without #", () => {
    assert.deepEqual(hexToRgb("#336699"), { r: 0x33, g: 0x66, b: 0x99 });
    assert.deepEqual(hexToRgb("369"), { r: 0x33, g: 0x66, b: 0x99 });
    assert.deepEqual(hexToRgb("#ABCDEF"), { r: 0xab, g: 0xcd, b: 0xef });
  });

  it("rejects anything else", () => {
    for (const bad of ["", "#12", "#12345", "#ggg", "rgb(0,0,0)"]) assert.throws(() => hexToRgb(bad), /not a hex/);
  });

  it("writes lowercase #rrggbb, rounded and clamped", () => {
    assert.equal(rgbToHex({ r: 0xab, g: 0x0c, b: 0xef }), "#ab0cef");
    assert.equal(rgbToHex({ r: 300, g: -4, b: 127.6 }), "#ff0080");
  });

  it("round-trips", () => {
    for (const hex of ["#000000", "#ffffff", "#336699", "#0a0b0c"]) assert.equal(rgbToHex(hexToRgb(hex)), hex);
  });
});
