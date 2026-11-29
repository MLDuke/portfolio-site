import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { paramDials, pickedRules, ruleDials, ruleSlots, SLOT_DEFAULTS, slotKey } from "./rule-dials.ts";
import { rules } from "./rules/index.ts";

describe("rule dials", () => {
  it("have a dial for every param of every rule, at its default", () => {
    for (const [id, rule] of Object.entries(rules)) {
      const dials = paramDials(id);
      assert.deepEqual(Object.keys(dials), Object.keys(rule.defaults), id);
      for (const [key, value] of Object.entries(rule.defaults)) {
        const dial = dials[key];
        assert.equal(Array.isArray(dial) ? dial[0] : dial, value, `${id}.${key}`);
        if (Array.isArray(dial)) {
          const [def, min, max] = dial;
          assert.ok(min <= def && def <= max, `${id}.${key} default outside its range`);
        }
      }
    }
  });

  it("offer every rule in every slot", () => {
    const folder = ruleDials(SLOT_DEFAULTS.map((d) => d.rule)) as Record<string, Record<string, unknown>>;
    assert.equal(Object.keys(folder).length, SLOT_DEFAULTS.length);
    for (const slot of Object.values(folder)) {
      const select = slot.rule as { options: { value: string }[] };
      assert.deepEqual(select.options.map((o) => o.value), Object.keys(rules));
    }
  });

  it("show only the picked rule's params in a slot", () => {
    const folder = ruleDials(["k-nearest", "distance", "colour-similarity"]) as Record<string, Record<string, unknown>>;
    assert.deepEqual(Object.keys(folder[slotKey(0)]), ["_collapsed", "enabled", "rule", "k-nearest"]);
    assert.deepEqual(Object.keys(folder[slotKey(2)]), ["_collapsed", "enabled", "rule", "Colour similarity"]);
  });
});

describe("ruleSlots", () => {
  it("reads every slot, on or off, in order", () => {
    const slots = ruleSlots({
      [slotKey(0)]: { enabled: false, rule: "distance", "Distance falloff": { p: 0.5, maxDistance: 80, falloff: 1 } },
      [slotKey(1)]: { enabled: true, rule: "k-nearest", "k-nearest": { k: 4, mutual: true } },
      [slotKey(2)]: { enabled: true, rule: "random-chance", "Random chance": { p: 0.1 } },
    });
    assert.deepEqual(slots, [
      { id: "distance", params: { p: 0.5, maxDistance: 80, falloff: 1 }, enabled: false },
      { id: "k-nearest", params: { k: 4, mutual: true }, enabled: true },
      { id: "random-chance", params: { p: 0.1 }, enabled: true },
    ]);
  });

  it("falls back to the slot defaults and the rule's defaults", () => {
    const slots = ruleSlots({ [slotKey(0)]: { enabled: true, rule: "distance" } });
    assert.deepEqual(slots[0], { id: "distance", params: {}, enabled: true });
    assert.deepEqual(
      slots.slice(1).map(({ id, enabled }) => ({ rule: id, enabled })),
      SLOT_DEFAULTS.slice(1),
    );
  });

  it("ignores an unknown rule", () => {
    assert.deepEqual(pickedRules({ [slotKey(0)]: { rule: "nope" } })[0], SLOT_DEFAULTS[0].rule);
  });
});
