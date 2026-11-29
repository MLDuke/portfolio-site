// The rule-slot dials: three fixed slots, each with an enabled toggle, a rule
// select and that rule's params. Slots that start off start collapsed. Pure functions, so index.tsx stays a shell.
//
// A slot shows only the selected rule's params, in a folder named after the
// rule. Switching rule swaps the folder, and dialkit drops values whose path
// is gone, so a rule's params never leak into another rule with a same-named
// param (both distance and random chance have a `p`, with different ranges).
//
// Defaults come from each rule's own `defaults`; this file adds only ranges.

import type { DialConfig } from "dialkit";
import type { Slot } from "./pipeline.ts";
import { rules } from "./rules/index.ts";

/** [min, max, step] for each numeric param. Booleans need no range. */
const RANGES: Record<string, Record<string, [number, number, number]>> = {
  "random-chance": { p: [0, 0.2, 0.001] },
  distance: { p: [0, 1, 0.01], maxDistance: [0, 600, 1], falloff: [0, 6, 0.1] },
  "k-nearest": { k: [0, 12, 1] },
  "colour-similarity": { threshold: [0, 0.5, 0.005], softness: [0, 0.5, 0.005], maxDistance: [0, 600, 1] },
};

/** Each slot's rule and on/off state when the sketch opens. */
export const SLOT_DEFAULTS: readonly { rule: string; enabled: boolean }[] = [
  { rule: "random-chance", enabled: true },
  { rule: "distance", enabled: false },
  { rule: "k-nearest", enabled: false },
];

/** The dial key of slot i: 'slot 1', 'slot 2', … (dialkit labels it "Slot 1"). */
export const slotKey = (i: number) => `slot ${i + 1}`;

/** One rule's params as dials, defaulting to the rule's own defaults. */
export function paramDials(ruleId: string): DialConfig {
  const rule = rules[ruleId];
  if (!rule) throw new Error(`paramDials: no rule "${ruleId}"`);
  const dials: DialConfig = {};
  for (const [key, value] of Object.entries(rule.defaults)) {
    if (typeof value === "boolean") {
      dials[key] = value;
    } else if (typeof value === "number") {
      const range = RANGES[ruleId]?.[key];
      if (!range) throw new Error(`paramDials: no range for ${ruleId}.${key}`);
      dials[key] = [value, ...range];
    }
  }
  return dials;
}

/** The whole `rules` folder, given the rule picked in each slot. */
export function ruleDials(picked: readonly string[]): DialConfig {
  const options = Object.values(rules).map((r) => ({ value: r.id, label: r.label }));
  const folder: DialConfig = {};
  SLOT_DEFAULTS.forEach((d, i) => {
    const id = picked[i] ?? d.rule;
    folder[slotKey(i)] = {
      _collapsed: !d.enabled,
      enabled: d.enabled,
      rule: { type: "select", options, default: d.rule },
      [rules[id].label]: paramDials(id),
    };
  });
  return folder;
}

type FolderValues = Record<string, Record<string, unknown>>;

/** The rule each slot's select shows now. */
export function pickedRules(values: FolderValues): string[] {
  return SLOT_DEFAULTS.map((d, i) => {
    const id = values[slotKey(i)]?.rule;
    return typeof id === "string" && id in rules ? id : d.rule;
  });
}

/**
 * The `rules` folder's values as config slots. Every slot is returned, on or
 * off, so slot numbers never shift. Params missing (just after a rule switch,
 * before its folder appears) fall back to the rule's defaults.
 */
export function ruleSlots(values: FolderValues): Slot[] {
  return pickedRules(values).map((id, i) => {
    const slot = values[slotKey(i)] ?? {};
    const params = slot[rules[id].label];
    return {
      id,
      params: params && typeof params === "object" ? { ...(params as Record<string, unknown>) } : {},
      enabled: typeof slot.enabled === "boolean" ? slot.enabled : SLOT_DEFAULTS[i].enabled,
    };
  });
}
