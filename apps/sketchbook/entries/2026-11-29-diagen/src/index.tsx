// Diagen: a diagram generator built on a small ECS. Nodes and connectors are
// both entities (components.ts); generators place nodes, rules score which
// pairs connect, styles decide how both are drawn (pipeline.ts).
//
// This file is the React shell: dials, stage size, and handing the draw list
// to the renderer. The renderer sees only the draw list, never the world.

import { useDialKitController } from "dialkit";
import { useEffect, useMemo, useRef, useState } from "react";
import { drawList } from "./draw.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build } from "./pipeline.ts";
import { pickedRules, ruleDials, ruleSlots, SLOT_DEFAULTS } from "./rule-dials.ts";
import { SvgRenderer } from "./svg-renderer.tsx";

// Room around the bounds, so a dot on the edge isn't clipped.
const PAD = 12;
const HEIGHT_MIN = 240;

export default function Diagen() {
  // The rule picked in each slot's select. Each slot shows its rule's params,
  // so the dial config depends on the dial values: this mirrors the selects
  // into state, one render behind.
  const [picked, setPicked] = useState(() => SLOT_DEFAULTS.map((d) => d.rule));

  const { values: p, setValue, getValues } = useDialKitController(
    "Diagen",
    {
      seed: [1, 1, 9999, 1],
      count: [150, 2, 1000, 1],
      height: [520, HEIGHT_MIN, 900, 10],
      regenerate: { type: "action", label: "Regenerate" },
      rules: ruleDials(picked),
    },
    {
      // Regenerate moves to the next seed, so every picture it shows can be
      // got back by setting the seed.
      onAction: (action) => {
        if (action === "regenerate") setValue("seed", (Math.round(getValues().seed) % 9999) + 1);
      },
    },
  );

  const rulesNow = p.rules as unknown as Parameters<typeof ruleSlots>[0];
  const pickedNow = pickedRules(rulesNow).join();
  useEffect(() => setPicked(pickedNow.split(",")), [pickedNow]);

  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => setWidth(Math.floor(entry.contentRect.width)));
    ro.observe(el);
    setWidth(Math.floor(el.getBoundingClientRect().width));
    return () => ro.disconnect();
  }, []);

  const height = Math.max(HEIGHT_MIN, Math.round(p.height));
  const seed = Math.round(p.seed);
  const count = Math.round(p.count);

  const items = useMemo(() => {
    if (width <= 2 * PAD) return [];
    const config: DiagramConfig = {
      seed,
      generators: [{ id: "scatter", params: { count } }],
      rules: ruleSlots(rulesNow),
      style: "network",
    };
    return drawList(build(config, { width: width - 2 * PAD, height: height - 2 * PAD }));
  }, [seed, count, rulesNow, width, height]);

  return (
    <div ref={containerRef} style={{ width: "100%" }}>
      {width > 0 && <SvgRenderer items={items} width={width} height={height} pad={PAD} />}
    </div>
  );
}
