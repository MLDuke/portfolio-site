// Image palette: the source image's `k` dominant colours, one node each.
//
// The image is sampled down to about 10,000 pixels, each converted to OKLab,
// and clustered with k-means: k-means++ picks the starting centres with the
// slot's stream, then up to 20 rounds of assign-and-average. Per cluster:
//
//   Colour   the centre, back in sRGB
//   Weight   its share of the sampled pixels, 0–1
//   Position the mean position of its pixels, in the fitted image
//   Label    the colour's hex
//
// Nodes are placed largest share first. An image with fewer than k distinct
// colours gives fewer nodes, and see-through pixels are left out of every
// share. With no image in ctx it places nothing.

import { oklabToRgb, rgbToHex, rgbToOklab } from "../colour.ts";
import { Colour, Label, Node, Position, Weight } from "../components.ts";
import { ALPHA_MIN, fitContain, pixel } from "../image.ts";
import type { NodeGenerator } from "../pipeline.ts";

export type ImagePaletteParams = { k: number };

/** About how many pixels the clustering looks at, whatever the image's size. */
export const SAMPLE_TARGET = 10_000;
const ROUNDS = 20;

export const imagePalette: NodeGenerator<ImagePaletteParams> = {
  id: "image-palette",
  label: "Image palette",
  defaults: { k: 12 },
  run(world, params, { rng, bounds, image }) {
    if (!image) return;
    const rect = fitContain(image, bounds);
    if (!(rect.width > 0 && rect.height > 0)) return;
    const k = Math.max(1, Math.round(params.k));

    // Every `stride`th pixel across and down, taking the centre pixel of each
    // stride × stride block, so the positions aren't pulled to a corner.
    const stride = Math.max(1, Math.ceil(Math.sqrt((image.width * image.height) / SAMPLE_TARGET)));
    const half = Math.floor(stride / 2);
    const L: number[] = [];
    const A: number[] = [];
    const B: number[] = [];
    const X: number[] = [];
    const Y: number[] = [];
    for (let y0 = 0; y0 < image.height; y0 += stride) {
      const py = Math.min(image.height - 1, y0 + half);
      for (let x0 = 0; x0 < image.width; x0 += stride) {
        const px = Math.min(image.width - 1, x0 + half);
        const { a, ...rgb } = pixel(image, px, py);
        if (a < ALPHA_MIN) continue;
        const lab = rgbToOklab(rgb);
        L.push(lab.L);
        A.push(lab.a);
        B.push(lab.b);
        X.push(rect.x + ((px + 0.5) / image.width) * rect.width);
        Y.push(rect.y + ((py + 0.5) / image.height) * rect.height);
      }
    }
    const n = L.length;
    if (n === 0) return;

    const dist2 = (i: number, c: Centre) => (L[i] - c.L) ** 2 + (A[i] - c.a) ** 2 + (B[i] - c.b) ** 2;

    // k-means++: the first centre is a random pixel; each next one is a pixel
    // drawn with odds in proportion to its squared distance from the nearest
    // centre so far. Once every pixel sits on a centre there's nothing left to
    // pick, so an image with fewer than k colours stops early.
    const centres: Centre[] = [];
    const first = Math.floor(rng() * n);
    centres.push({ L: L[first], a: A[first], b: B[first] });
    const near = new Float64Array(n);
    for (let i = 0; i < n; i++) near[i] = dist2(i, centres[0]);
    while (centres.length < k) {
      let total = 0;
      for (let i = 0; i < n; i++) total += near[i];
      if (total <= 1e-12) break;
      let r = rng() * total;
      let pick = -1;
      for (let i = 0; i < n; i++) {
        if (near[i] === 0) continue;
        pick = i;
        r -= near[i];
        if (r < 0) break;
      }
      const c = { L: L[pick], a: A[pick], b: B[pick] };
      centres.push(c);
      for (let i = 0; i < n; i++) near[i] = Math.min(near[i], dist2(i, c));
    }

    // Lloyd's rounds: assign each pixel to its nearest centre, then move each
    // centre to the mean of its pixels. Stops when no pixel changes cluster.
    const of = new Int32Array(n).fill(-1);
    for (let round = 0; round < ROUNDS; round++) {
      let changed = false;
      for (let i = 0; i < n; i++) {
        let best = 0;
        let bestD = Infinity;
        for (let c = 0; c < centres.length; c++) {
          const d = dist2(i, centres[c]);
          if (d < bestD) {
            bestD = d;
            best = c;
          }
        }
        if (of[i] !== best) {
          of[i] = best;
          changed = true;
        }
      }
      if (!changed) break;
      const sums = centres.map(() => ({ L: 0, a: 0, b: 0, count: 0 }));
      for (let i = 0; i < n; i++) {
        const s = sums[of[i]];
        s.L += L[i];
        s.a += A[i];
        s.b += B[i];
        s.count++;
      }
      // A centre that lost every pixel keeps its place; it's dropped below.
      sums.forEach((s, c) => {
        if (s.count > 0) centres[c] = { L: s.L / s.count, a: s.a / s.count, b: s.b / s.count };
      });
    }

    const clusters = centres.map((centre, c) => ({ c, centre, count: 0, x: 0, y: 0 }));
    for (let i = 0; i < n; i++) {
      const cl = clusters[of[i]];
      cl.count++;
      cl.x += X[i];
      cl.y += Y[i];
    }
    const kept = clusters.filter((cl) => cl.count > 0).sort((p, q) => q.count - p.count || p.c - q.c);
    for (const cl of kept) {
      const rgb = oklabToRgb(cl.centre);
      const e = world.spawn();
      world.add(e, Node);
      world.add(e, Position, { x: cl.x / cl.count, y: cl.y / cl.count });
      world.add(e, Colour, rgb);
      world.add(e, Weight, { value: cl.count / n });
      world.add(e, Label, { text: rgbToHex(rgb) });
    }
  },
};

interface Centre {
  L: number;
  a: number;
  b: number;
}
