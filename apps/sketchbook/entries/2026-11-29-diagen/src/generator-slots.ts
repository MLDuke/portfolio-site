// The generator slots' dials, and turning their values into config slots.
//
// dialkit's panel is static, so there are always SLOT_COUNT slot folders. Each
// has an `enabled` toggle, a generator select and one sub-folder per generator
// with that generator's params; only the selected generator's folder is read.

import type { DialConfig } from "dialkit";
import { generators } from "./generators/index.ts";
import { LAYOUTS } from "./generators/points.ts";
import type { Slot } from "./pipeline.ts";

export const SLOT_COUNT = 3;

/** Each slot's starting generator and toggle. Slot 1 is on; the others are off. */
const SLOT_DEFAULTS: { id: string; enabled: boolean }[] = [
  { id: "scatter", enabled: true },
  { id: "poisson-disk", enabled: false },
  { id: "jittered-grid", enabled: false },
];

/**
 * [min, max, step] for every param of every generator; the default comes from
 * the generator. A step of 1 or more rounds the value to a whole number.
 */
export const paramRanges: Record<string, Record<string, [number, number, number]>> = {
  scatter: { count: [2, 1000, 1] },
  // Below 20, a wide stage passes the 1,000-node cap.
  "poisson-disk": { minDistance: [20, 160, 1] },
  "jittered-grid": { cols: [1, 40, 1], rows: [1, 25, 1], jitter: [0, 1, 0.01] },
  "image-pixels": { count: [2, 1000, 1], luminance: [0, 1, 0.01] },
  "image-palette": { k: [1, 24, 1] },
};

/** The choices for every param that's a select rather than a number. */
export const paramOptions: Record<string, Record<string, readonly string[]>> = {
  "image-pixels": { layout: LAYOUTS },
};

/** The dials key for slot i (0-based), as the panel shows it: "slot 1", "slot 2", … */
export const slotKey = (i: number) => `slot ${i + 1}`;

function slotDials(i: number): DialConfig {
  const { id: selected, enabled } = SLOT_DEFAULTS[i];
  const folder: DialConfig = {
    enabled,
    generator: {
      type: "select",
      options: Object.values(generators).map((g) => ({ value: g.id, label: g.label })),
      default: selected,
    },
  };
  if (!enabled) folder._collapsed = true;
  for (const gen of Object.values(generators)) {
    const params: DialConfig = {};
    if (gen.id !== selected) params._collapsed = true;
    // In the order the generator lists its defaults.
    for (const [name, value] of Object.entries(gen.defaults)) {
      const range = paramRanges[gen.id]?.[name];
      const options = paramOptions[gen.id]?.[name];
      if (range) params[name] = [value as number, ...range];
      else if (options) params[name] = { type: "select", options: [...options], default: value as string };
    }
    folder[gen.label] = params;
  }
  return folder;
}

export const generatorDials: DialConfig = Object.fromEntries(
  Array.from({ length: SLOT_COUNT }, (_, i) => [slotKey(i), slotDials(i)]),
);

type Values = Readonly<Record<string, unknown>>;

/**
 * The generators folder's values as config slots: always SLOT_COUNT of them,
 * in slot order, with the ones that are off marked `enabled: false` rather than
 * dropped, so each keeps its index (and its stream; see pipeline.ts build).
 */
export function generatorSlots(values: Values): Slot[] {
  return Array.from({ length: SLOT_COUNT }, (_, i) => {
    const slot = (values[slotKey(i)] ?? {}) as Values;
    const id = typeof slot.generator === "string" && generators[slot.generator] ? slot.generator : SLOT_DEFAULTS[i].id;
    const gen = generators[id];
    const raw = (slot[gen.label] ?? {}) as Values;
    const params: Record<string, unknown> = {};
    for (const [name, [, , step]] of Object.entries(paramRanges[id] ?? {})) {
      const v = raw[name];
      if (typeof v === "number") params[name] = step >= 1 ? Math.round(v) : v;
    }
    for (const [name, options] of Object.entries(paramOptions[id] ?? {})) {
      const v = raw[name];
      if (typeof v === "string" && options.includes(v)) params[name] = v;
    }
    const enabled = typeof slot.enabled === "boolean" ? slot.enabled : SLOT_DEFAULTS[i].enabled;
    return { id, params, enabled };
  });
}
