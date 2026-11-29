import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { DialConfig } from "dialkit";
import { generatorDials, generatorSlots, paramOptions, paramRanges, SLOT_COUNT, slotKey } from "./generator-slots.ts";
import { generators } from "./generators/index.ts";

/** The values dialkit starts a folder with: each dial's default. */
function defaultsOf(config: DialConfig): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [key, v] of Object.entries(config)) {
    if (key === "_collapsed") continue;
    if (Array.isArray(v)) out[key] = v[0];
    else if (v && typeof v === "object" && "type" in v) out[key] = (v as { default?: string }).default;
    else if (v && typeof v === "object") out[key] = defaultsOf(v as DialConfig);
    else out[key] = v;
  }
  return out;
}

const folder = (i: number) => generatorDials[slotKey(i)] as DialConfig;

describe("generator slots", () => {
  it("has fixed slots, with slot 1 on and the rest off", () => {
    const slots = generatorSlots(defaultsOf(generatorDials));
    assert.equal(slots.length, SLOT_COUNT);
    assert.deepEqual(slots.map((s) => s.enabled), [true, false, false]);
  });

  it("starts slot 1 as the first slice's scatter", () => {
    assert.deepEqual(generatorSlots(defaultsOf(generatorDials))[0], {
      id: "scatter",
      params: { count: 150 },
      enabled: true,
    });
  });

  it("offers every generator in every slot, with a folder of its params", () => {
    for (let i = 0; i < SLOT_COUNT; i++) {
      const select = folder(i).generator as { options: { value: string }[] };
      assert.deepEqual(select.options.map((o) => o.value), Object.keys(generators));
      for (const gen of Object.values(generators)) assert.ok(folder(i)[gen.label], `${slotKey(i)} lacks ${gen.label}`);
    }
  });

  it("has a range or options for every param of every generator, holding its default", () => {
    for (const gen of Object.values(generators)) {
      const ranges = paramRanges[gen.id];
      const options = paramOptions[gen.id] ?? {};
      assert.ok(ranges, `no ranges for ${gen.id}`);
      assert.deepEqual([...Object.keys(ranges), ...Object.keys(options)].sort(), Object.keys(gen.defaults).sort());
      for (const [name, [min, max]] of Object.entries(ranges)) {
        const d = gen.defaults[name] as number;
        assert.ok(d >= min && d <= max, `${gen.id}.${name} default ${d} is outside [${min}, ${max}]`);
      }
      for (const [name, choices] of Object.entries(options)) {
        assert.ok(choices.includes(gen.defaults[name] as string), `${gen.id}.${name} default isn't a choice`);
      }
    }
  });

  it("reads a select param, and falls back to the default for a value it doesn't offer", () => {
    const values = defaultsOf(generatorDials);
    const s1 = values[slotKey(0)] as Record<string, Record<string, unknown>>;
    s1.generator = "image-pixels" as never;
    s1["Image pixels"].layout = "grid";
    assert.deepEqual(generatorSlots(values)[0].params, { count: 600, layout: "grid", luminance: 0.02 });
    s1["Image pixels"].layout = "spiral";
    assert.equal(generatorSlots(values)[0].params.layout, undefined);
  });

  it("reads only the selected generator's params", () => {
    const values = defaultsOf(generatorDials);
    const s2 = values[slotKey(1)] as Record<string, Record<string, unknown>>;
    s2.enabled = true as never;
    s2.generator = "jittered-grid" as never;
    s2["Jittered grid"].cols = 5.4;
    const slot = generatorSlots(values)[1];
    assert.deepEqual(slot, { id: "jittered-grid", params: { cols: 5, rows: 8, jitter: 0.3 }, enabled: true });
  });

  it("keeps a slot that's off in its place", () => {
    const values = defaultsOf(generatorDials);
    (values[slotKey(0)] as Record<string, unknown>).enabled = false;
    (values[slotKey(2)] as Record<string, unknown>).enabled = true;
    const slots = generatorSlots(values);
    assert.deepEqual(slots.map((s) => [s.id, s.enabled]), [
      ["scatter", false],
      ["poisson-disk", false],
      ["jittered-grid", true],
    ]);
  });
});
