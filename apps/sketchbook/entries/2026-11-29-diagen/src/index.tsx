// Diagen: a diagram generator built on a small ECS. Nodes and connectors are
// both entities (components.ts); generators place nodes, rules score which
// pairs connect, styles decide how both are drawn (pipeline.ts).
//
// This file is the React shell: dials, stage size, and handing the draw list
// to the renderer. The renderer sees only the draw list, never the world.

import { useDialKitController } from "dialkit";
import { useEffect, useMemo, useRef, useState } from "react";
import { drawList } from "./draw.ts";
import { generatorDials, generatorSlots } from "./generator-slots.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build } from "./pipeline.ts";
import { SvgRenderer } from "./svg-renderer.tsx";

// Room around the bounds, so a dot on the edge isn't clipped.
const PAD = 12;
const HEIGHT_MIN = 240;

export default function Diagen() {
  const { values: p, setValue, getValues } = useDialKitController(
    "Diagen",
    {
      seed: [1, 1, 9999, 1],
      p: [0.02, 0, 0.2, 0.001],
      height: [520, HEIGHT_MIN, 900, 10],
      regenerate: { type: "action", label: "Regenerate" },
      generators: generatorDials,
    },
    {
      // Regenerate moves to the next seed, so every picture it shows can be
      // got back by setting the seed.
      onAction: (action) => {
        if (action === "regenerate") setValue("seed", (Math.round(getValues().seed) % 9999) + 1);
      },
    },
  );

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
  const slots = generatorSlots(p.generators);
  // The memo keys on the slots' contents, so a new but equal list doesn't rebuild.
  const slotsKey = JSON.stringify(slots);

  const items = useMemo(() => {
    if (width <= 2 * PAD) return [];
    const config: DiagramConfig = {
      seed,
      generators: slots,
      rules: [{ id: "random-chance", params: { p: p.p } }],
      style: "network",
    };
    return drawList(build(config, { width: width - 2 * PAD, height: height - 2 * PAD }));
  }, [seed, slotsKey, p.p, width, height]);

  return (
    <div ref={containerRef} style={{ width: "100%" }}>
      {width > 0 && <SvgRenderer items={items} width={width} height={height} pad={PAD} />}
    </div>
  );
}
