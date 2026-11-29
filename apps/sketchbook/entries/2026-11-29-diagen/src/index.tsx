// Diagen: a diagram generator built on a small ECS. Nodes and connectors are
// both entities (components.ts); generators place nodes, rules score which
// pairs connect, styles decide how both are drawn (pipeline.ts).
//
// This file is the React shell: dials, stage size, and handing the draw list
// to the renderer. The renderer sees only the draw list, never the world.
//
// Live mode builds the world once, then steps that same world in fixed ticks
// (clock.ts) and redraws on a frame counter. A dial that changes the build
// (seed, generator slots, rules, size) builds afresh at tick 0; the force dials apply from
// the next tick on. While rewiring is on, so do the rule dials: rewiring scores
// with them from the next tick, and the world isn't rebuilt.

import { useDialKitController } from "dialkit";
import { useEffect, useMemo, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { TICK, ticksFor } from "./clock.ts";
import { drawList } from "./draw.ts";
import exampleUrl from "./example.png";
import { generatorDials, generatorSlots } from "./generator-slots.ts";
import { IMAGE_GENERATORS } from "./generators/index.ts";
import { fitContain } from "./image.ts";
import { useImageInput } from "./image-input.tsx";
import type { DiagramConfig, Slot } from "./pipeline.ts";
import { build, nodesPlaced, step, ticksRun } from "./pipeline.ts";
import { pickedRules, ruleDials, ruleSlots, SLOT_DEFAULTS } from "./rule-dials.ts";
import { restyle, styles } from "./styles.ts";
import type { Backdrop } from "./svg-renderer.tsx";
import { SvgRenderer } from "./svg-renderer.tsx";
import { batch } from "./svg-batch.ts";
import { forceDefaults } from "./systems/force.ts";
import { connectorsFormed, rewireDefaults } from "./systems/rewire.ts";

// Room around the bounds, so a dot on the edge isn't clipped.
const PAD = 12;
const HEIGHT_MIN = 240;
// Live mode's node budget (MDU-83). Past it, live mode uses the first 500.
const LIVE_MAX_NODES = 500;

const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

const buttonStyle: CSSProperties = {
  padding: "6px 12px",
  borderRadius: 8,
  border: "1px solid #333",
  background: "#1e2027",
  color: "inherit",
  cursor: "pointer",
};

export default function Diagen() {
  // The rule picked in each slot's select. Each slot shows its rule's params,
  // so the dial config depends on the dial values: this mirrors the selects
  // into state, one render behind.
  const [picked, setPicked] = useState(() => SLOT_DEFAULTS.map((d) => d.rule));

  const { values: p, setValue, getValues } = useDialKitController(
    "Diagen",
    {
      seed: [1, 1, 9999, 1],
      height: [520, HEIGHT_MIN, 900, 10],
      style: {
        type: "select",
        options: Object.values(styles).map((s) => ({ value: s.id, label: s.label })),
        default: "network",
      },
      // Static builds once. Live keeps stepping the force layout: springs
      // along connectors, a push between every pair, a pull to the centre.
      live: {
        mode: { type: "select", options: ["static", "live"], default: "static" },
        layout: true,
        springLength: [forceDefaults.springLength, 5, 200, 1],
        springStrength: [forceDefaults.springStrength, 0, 20, 0.1],
        repulsion: [forceDefaults.repulsion, 0, 100000, 500],
        centrePull: [forceDefaults.centrePull, 0, 3, 0.01],
        damping: [forceDefaults.damping, 0, 20, 0.1],
        // Rewiring forms and breaks connectors as the run goes, scored by the
        // rules dials as they are now. On or off apart from the layout.
        rewiring: {
          enabled: true,
          formRate: [rewireDefaults.formRate, 0, 30, 0.1],
          breakRate: [rewireDefaults.breakRate, 0, 30, 0.1],
          samples: [rewireDefaults.samples, 0, 2000, 10],
          fadeIn: [rewireDefaults.fadeIn, 0, 3, 0.05],
          fadeOut: [rewireDefaults.fadeOut, 0, 3, 0.05],
          rebuildEvery: [rewireDefaults.rebuildEvery, 1, 240, 1],
        },
      },
      // The source image, drawn under the network while an image generator
      // is in use, where the generators placed their nodes.
      image: {
        show: true,
        opacity: [0.5, 0, 1, 0.05],
      },
      regenerate: { type: "action", label: "Regenerate" },
      generators: generatorDials,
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
  // The slots as a string, so the world rebuilds only when a rule dial changes,
  // not on every dial (the style dial restyles without a rebuild).
  const ruleSlotsNow = ruleSlots(rulesNow);
  const rulesKey = JSON.stringify(ruleSlotsNow);

  // The source image for the image generators: the eyes photo until a drop or
  // "Choose image" replaces it.
  const input = useImageInput(exampleUrl, "example.png");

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

  const live = p.live.mode === "live";
  const height = Math.max(HEIGHT_MIN, Math.round(p.height));
  const seed = Math.round(p.seed);
  const slots = generatorSlots(p.generators);
  // The memo keys on the slots' contents, so a new but equal list doesn't rebuild.
  const slotsKey = JSON.stringify(slots);

  // Bumped by "restart", to build the same world again at tick 0.
  const [restarts, setRestarts] = useState(0);
  // Bumped after the world is stepped, to redraw it.
  const [frame, setFrame] = useState(0);
  const [playing, setPlaying] = useState(() => !window.matchMedia(REDUCED_MOTION).matches);
  const running = live && playing;

  // The force dials, read by the loop at every tick, so moving one doesn't
  // rebuild: it changes the run from the next tick on.
  const systems = useRef<Slot[]>([]);
  const { enabled: rewiringOn, ...rewiring } = p.live.rewiring;
  systems.current = [
    {
      id: "force",
      enabled: p.live.layout,
      params: {
        springLength: p.live.springLength,
        springStrength: p.live.springStrength,
        repulsion: p.live.repulsion,
        centrePull: p.live.centrePull,
        damping: p.live.damping,
      },
    },
    { id: "rewire", enabled: rewiringOn, params: rewiring },
  ];

  // The rules the world is built with. While rewiring runs, a rule dial
  // reaches the run through step(), at the next tick, so it mustn't rebuild
  // the world; with rewiring off it rebuilds, as before. Switching rewiring
  // off doesn't rebuild by itself. Static mode and restart always build with
  // the rules as they are now.
  const buildRulesKey = useRef(rulesKey);
  const seenRulesKey = useRef(rulesKey);
  if (!live || (!rewiringOn && rulesKey !== seenRulesKey.current)) buildRulesKey.current = rulesKey;
  seenRulesKey.current = rulesKey;
  const buildRules = buildRulesKey.current;

  // Built once per change to what build() reads, then stepped in place. A
  // switch of mode builds afresh too, so static always shows tick 0. The
  // style dial isn't one of those: the world is restyled in place below, so
  // switching looks never regenerates a node or connector, or restarts a run.
  const built = useMemo(() => {
    if (width <= 2 * PAD) return null;
    const config: DiagramConfig = {
      seed,
      generators: slots,
      rules: JSON.parse(buildRules) as DiagramConfig["rules"],
      style: "network",
      maxNodes: live ? LIVE_MAX_NODES : undefined,
    };
    const bounds = { width: width - 2 * PAD, height: height - 2 * PAD };
    return { config, world: build(config, bounds, input.image ?? undefined) };
  }, [seed, slotsKey, buildRules, width, height, live, restarts, input.image]);
  const usesImage = slots.some((s) => s.enabled !== false && IMAGE_GENERATORS.includes(s.id));
  const backdrop: Backdrop | null =
    usesImage && p.image.show && input.image && input.url
      ? {
          ...fitContain(input.image, { width: width - 2 * PAD, height: height - 2 * PAD }),
          href: input.url,
          opacity: p.image.opacity,
        }
      : null;
  const world = built?.world ?? null;

  /**
   * `ticks` ticks of the built world, with the live and rule dials as they are
   * now. A tick system can't write looks, so any connector rewiring formed is
   * given one afterwards, by restyling once.
   */
  const tick = (ticks = 1) => {
    if (!built) return;
    const formed = connectorsFormed(built.world);
    const config = { ...built.config, rules: ruleSlotsNow, systems: systems.current };
    for (let i = 0; i < ticks; i++) step(built.world, config, TICK);
    if (connectorsFormed(built.world) !== formed) restyle(built.world, p.style);
  };

  // Looks don't depend on where nodes are, so a restyle per style change is
  // enough; it isn't redone every frame.
  const styled = useMemo(() => (world ? restyle(world, p.style) : null), [world, p.style]);

  // Batched here, not in the renderer: a few long paths are a cheap prop for
  // React to compare every frame, where thousands of items are not.
  const items = useMemo(() => (styled ? batch(drawList(styled)) : []), [styled, p.style, frame]);

  // Reduced motion can change while the page is open: follow it, but only to
  // stop, never to start something the reader paused.
  useEffect(() => {
    const mq = window.matchMedia(REDUCED_MOTION);
    const onChange = () => mq.matches && setPlaying(false);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);

  const tickRef = useRef(tick);
  tickRef.current = tick;

  // The frame loop. Real time only decides how many fixed ticks to run; the
  // ticks themselves always get TICK, so a run replays exactly.
  useEffect(() => {
    if (!running || !world) return;
    let raf = 0;
    let last: number | null = null;
    let carry = 0;
    const onFrame = (now: number) => {
      const due = ticksFor(carry, last === null ? 0 : (now - last) / 1000);
      last = now;
      carry = due.carry;
      if (due.ticks > 0) {
        tickRef.current(due.ticks);
        setFrame((f) => f + 1);
      }
      raf = requestAnimationFrame(onFrame);
    };
    raf = requestAnimationFrame(onFrame);
    return () => cancelAnimationFrame(raf);
  }, [running, world]);

  const stepOnce = () => {
    tick();
    setFrame((f) => f + 1);
  };

  return (
    <div ref={containerRef} style={{ width: "100%", display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: "#8b93a5" }}>
        <button onClick={input.choose} style={buttonStyle}>
          Choose image
        </button>
        {input.fileInput}
        <span style={{ color: input.error ? "#e07a7a" : undefined }}>
          {input.error ?? input.name}
          {!input.error && input.name && !usesImage && " · pick Image pixels or Image palette in a generator slot to use it"}
        </span>
      </div>
      {live && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 12, color: "#8b93a5" }}>
          <button onClick={() => setPlaying((v) => !v)} style={buttonStyle}>
            {playing ? "pause" : "play"}
          </button>
          <button
            onClick={stepOnce}
            disabled={playing}
            title={playing ? "Pause to step one tick at a time" : undefined}
            style={{ ...buttonStyle, opacity: playing ? 0.5 : 1, cursor: playing ? "default" : "pointer" }}
          >
            step
          </button>
          <button
            onClick={() => {
              buildRulesKey.current = rulesKey;
              setRestarts((r) => r + 1);
            }}
            style={buttonStyle}
          >
            restart
          </button>
          <span style={{ fontVariantNumeric: "tabular-nums" }}>
            tick {world ? ticksRun(world) : 0}
            {world && nodesPlaced(world) > LIVE_MAX_NODES &&
              ` · live mode runs the first ${LIVE_MAX_NODES} of ${nodesPlaced(world)} nodes`}
          </span>
        </div>
      )}
      <div
        {...input.dropTarget}
        style={{
          minHeight: height,
          borderRadius: 8,
          outline: input.dragging ? "2px dashed #3d7cf2" : "2px dashed transparent",
          outlineOffset: 4,
        }}
      >
        {width > 0 && <SvgRenderer items={items} width={width} height={height} pad={PAD} backdrop={backdrop} />}
      </div>
    </div>
  );
}
