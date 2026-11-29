// Image pixels: about `count` points laid out over the source image (random,
// Poisson or grid, from points.ts), each a node in the colour of the pixel
// under it, so the picture shows through the network.
//
// The image is fitted inside the bounds (fitContain) and the points are laid
// out over that rectangle only. A point whose pixel is see-through, or darker
// than `luminance`, is skipped: those would vanish into the dark stage. So
// `count` is the points laid out, and fewer may be placed.
//
// With no image in ctx it places nothing.

import { Colour, Node, Position } from "../components.ts";
import { ALPHA_MIN, fitContain, luminance, pixel, pixelAt } from "../image.ts";
import type { NodeGenerator } from "../pipeline.ts";
import type { Layout } from "./points.ts";
import { LAYOUTS, paramsFor, points } from "./points.ts";

export type ImagePixelsParams = { count: number; layout: Layout; luminance: number };

export const imagePixels: NodeGenerator<ImagePixelsParams> = {
  id: "image-pixels",
  label: "Image pixels",
  defaults: { count: 600, layout: "poisson", luminance: 0.02 },
  run(world, params, { rng, bounds, image }) {
    if (!image) return;
    const rect = fitContain(image, bounds);
    if (!(rect.width > 0 && rect.height > 0)) return;
    const layout = LAYOUTS.includes(params.layout) ? params.layout : "random";
    const area = { width: rect.width, height: rect.height };
    for (const p of points(layout, paramsFor(layout, params.count, area), area, rng)) {
      const { px, py } = pixelAt(image, p.x / rect.width, p.y / rect.height);
      const { a, ...rgb } = pixel(image, px, py);
      if (a < ALPHA_MIN || luminance(rgb) < params.luminance) continue;
      const n = world.spawn();
      world.add(n, Node);
      world.add(n, Position, { x: rect.x + p.x, y: rect.y + p.y });
      world.add(n, Colour, rgb);
    }
  },
};
