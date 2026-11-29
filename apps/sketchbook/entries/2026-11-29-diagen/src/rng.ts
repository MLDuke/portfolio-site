// Seeded randomness. Every random number in Diagen comes from an Rng made
// here, so a diagram renders identically on reload.
//
// fork() derives an independent stream from a seed and a label. Each phase and
// slot gets its own ('gen:0', 'connect', 'tick'), so changing how one phase
// draws numbers never shifts the numbers another phase sees.

/** Returns a float in [0, 1). */
export type Rng = () => number;

/** mulberry32: small, fast, and good enough for layout. */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** 32-bit FNV-1a over the string's UTF-16 code units. */
export function fnv1a(text: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

/** The seed of the stream named `label` under `seed`. Forks nest: forkSeed(forkSeed(s, 'a'), 'b'). */
export function forkSeed(seed: number, label: string): number {
  return fnv1a(`${seed >>> 0}:${label}`);
}

export function fork(seed: number, label: string): Rng {
  return mulberry32(forkSeed(seed, label));
}
