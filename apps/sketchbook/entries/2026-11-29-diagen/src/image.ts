// The source image, as the generators see it: decoded pixels in memory. The
// React shell decodes a file into an ImageSource (image-input.tsx); everything
// here is plain maths over that, so the image generators run under node:test.

import { srgbToLinear } from "./colour.ts";
import type { Rgb } from "./components.ts";
import type { Bounds } from "./pipeline.ts";

/** Decoded pixels, row by row: r, g, b, a per pixel, each 0–255, not premultiplied. */
export interface ImageSource {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

/** A rectangle in the bounds: (x, y) is its top-left corner. */
export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/**
 * Where the image sits in the bounds: as large as fits whole, keeping its
 * aspect ratio, and centred (CSS's `object-fit: contain`).
 */
export function fitContain(image: ImageSource, bounds: Bounds): Rect {
  if (!(image.width > 0 && image.height > 0)) return { x: bounds.width / 2, y: bounds.height / 2, width: 0, height: 0 };
  const scale = Math.max(0, Math.min(bounds.width / image.width, bounds.height / image.height));
  const width = image.width * scale;
  const height = image.height * scale;
  return { x: (bounds.width - width) / 2, y: (bounds.height - height) / 2, width, height };
}

/** Pixels below this alpha count as empty: the generators skip them. */
export const ALPHA_MIN = 128;

/** The pixel at column px, row py: its colour and alpha. */
export function pixel(image: ImageSource, px: number, py: number): Rgb & { a: number } {
  const i = (py * image.width + px) * 4;
  const d = image.data;
  return { r: d[i], g: d[i + 1], b: d[i + 2], a: d[i + 3] };
}

/** The column and row of the pixel under (u, v), a point in [0, 1] × [0, 1] of the image. */
export function pixelAt(image: ImageSource, u: number, v: number): { px: number; py: number } {
  return {
    px: Math.min(image.width - 1, Math.max(0, Math.floor(u * image.width))),
    py: Math.min(image.height - 1, Math.max(0, Math.floor(v * image.height))),
  };
}

/** Relative luminance (Rec. 709 weights on linear light), 0 for black to 1 for white. */
export function luminance({ r, g, b }: Rgb): number {
  return 0.2126 * srgbToLinear(r / 255) + 0.7152 * srgbToLinear(g / 255) + 0.0722 * srgbToLinear(b / 255);
}
