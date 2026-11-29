import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { Connector, Life, Node, Origin, Position } from "../components.ts";
import { TICK } from "../clock.ts";
import { drawList } from "../draw.ts";
import type { World } from "../ecs.ts";
import { connectorBetween } from "../graph.ts";
import type { ConnectionRule, DiagramConfig, Slot } from "../pipeline.ts";
import { build, step } from "../pipeline.ts";
import { rules } from "../rules/index.ts";
import { restyle } from "../styles.ts";
import { dataSnapshot, nodePositions } from "../testing.ts";
import type { RewireParams } from "./rewire.ts";
import { connectorsFormed } from "./rewire.ts";

const bounds = { width: 600, height: 400 };

// A rate of 1/TICK makes the per-tick chance rate · score · dt equal the score,
// so a sampled pair at score 1 forms (or at score 0 breaks) on the spot.
const CERTAIN = 1 / TICK;

const chance = (p: number): Slot[] => [{ id: "random-chance", params: { p } }];

function config(o: {
  seed?: number;
  count?: number;
  rules?: Slot[];
  rewire?: Partial<RewireParams>;
  force?: boolean;
}): DiagramConfig {
  return {
    seed: o.seed ?? 42,
    generators: [{ id: "scatter", params: { count: o.count ?? 40 } }],
    rules: o.rules ?? chance(0.05),
    style: "network",
    systems: [
      ...(o.force ? [{ id: "force", params: {} }] : []),
      { id: "rewire", params: { ...o.rewire } },
    ],
  };
}

function run(w: World, c: DiagramConfig, ticks: number) {
  for (let t = 0; t < ticks; t++) step(w, c, TICK);
  return w;
}

const connectors = (w: World) => w.query(Connector).length;
const lifeOf = (w: World, a: number, b: number) => {
  const c = connectorBetween(w, a, b);
  return c === undefined ? undefined : w.get(c, Life);
};

describe("rewire", () => {
  it("never forms a pair whose chance is 0", () => {
    const c = config({ rules: chance(0), rewire: { formRate: CERTAIN, samples: 500 } });
    const w = build(c, bounds);
    run(w, c, 600);
    assert.equal(connectors(w), 0);
    assert.equal(connectorsFormed(w), 0);
  });

  it("never breaks a connector whose chance is 1", () => {
    const n = 30;
    const c = config({ count: n, rules: chance(1), rewire: { breakRate: CERTAIN, samples: 500 } });
    const w = build(c, bounds);
    run(w, c, 600);
    assert.equal(connectors(w), (n * (n - 1)) / 2);
    assert.equal(w.query(Life).length, 0);
  });

  it("fades a new connector in, then it's alive, with its strongest slot as Origin", () => {
    const fadeIn = 10 * TICK;
    const rules2: Slot[] = [...chance(0.5), ...chance(1)];
    const c = config({ count: 2, rules: rules2, rewire: { formRate: CERTAIN, samples: 1, fadeIn } });
    const w = restyle(build({ ...c, rules: chance(0) }, bounds), "network");
    const [a, b] = w.query(Node);

    run(w, c, 1);
    const made = connectorBetween(w, a, b)!;
    assert.deepEqual(w.get(made, Origin), { by: "rule:1" });
    assert.equal(w.get(made, Life)!.state, "forming");

    const fades: number[] = [];
    for (let t = 0; t < 9; t++) {
      run(w, c, 1);
      fades.push(lifeOf(w, a, b)!.fade);
    }
    assert.ok(fades.every((f, i) => f > 0 && f < 1 && (i === 0 || f > fades[i - 1])), `${fades}`);
    run(w, c, 1);
    assert.deepEqual(lifeOf(w, a, b), { age: 0, state: "alive", fade: 1 });
  });

  it("fades a breaking connector out and then despawns it", () => {
    const fadeOut = 0.5;
    const c = config({ count: 2, rules: chance(0), rewire: { breakRate: CERTAIN, samples: 1, fadeOut } });
    const w = restyle(build({ ...c, rules: chance(1) }, bounds), "network");
    const [a, b] = w.query(Node);
    const doomed = connectorBetween(w, a, b)!;

    run(w, c, 1);
    assert.equal(w.get(doomed, Life)!.state, "breaking");
    const alphas: number[] = [];
    for (let t = 0; t < Math.round(fadeOut / TICK) - 1; t++) {
      run(w, c, 1);
      const line = drawList(w).find((i) => i.kind === "line");
      assert.ok(line && line.kind === "line", `gone early, at tick ${t}`);
      alphas.push(line.alpha);
    }
    assert.ok(alphas.every((f, i) => f > 0 && f < 1 && (i === 0 || f < alphas[i - 1])), `${alphas}`);

    run(w, c, 1);
    assert.equal(w.isAlive(doomed), false);
    assert.equal(connectors(w), 0);
  });

  it("doesn't re-form a breaking pair until it's gone", () => {
    // Score 0.5 under a certain rate: forms and breaks are both coin flips, so
    // a breaking pair would re-form at once if it were sampled for forming.
    const c = config({
      count: 2,
      rules: chance(0.5),
      rewire: { formRate: CERTAIN, breakRate: CERTAIN, samples: 1, fadeIn: 0, fadeOut: 0.5 },
    });
    const w = build(c, bounds);
    const [a, b] = w.query(Node);
    let breaks = 0;
    for (let t = 0; t < 2000; t++) {
      const before = connectorBetween(w, a, b);
      const wasBreaking = before !== undefined && w.get(before, Life)?.state === "breaking";
      run(w, c, 1);
      if (!wasBreaking) continue;
      breaks++;
      // Until it's despawned, it stays the pair's connector and keeps breaking.
      if (w.isAlive(before)) {
        assert.equal(connectorBetween(w, a, b), before);
        assert.equal(w.get(before, Life)!.state, "breaking", `re-formed at tick ${t}`);
      }
    }
    assert.ok(breaks > 0);
  });

  it("plays the same run twice from the same seed, and another from another", () => {
    const c = (seed: number) => config({ seed, count: 120, force: true, rewire: { formRate: 20, breakRate: 20 } });
    const once = run(build(c(7), bounds), c(7), 300);
    const twice = run(build(c(7), bounds), c(7), 300);
    assert.ok(connectorsFormed(once) > 0);
    assert.equal(dataSnapshot(once), dataSnapshot(twice));
    assert.notEqual(dataSnapshot(once), dataSnapshot(run(build(c(8), bounds), c(8), 300)));
  });

  it("runs without the force layout, and the layout without it", () => {
    const rewireOnly = config({ count: 60, rewire: { formRate: 20, breakRate: 20 } });
    const w = build(rewireOnly, bounds);
    const at = nodePositions(build(rewireOnly, bounds));
    const before = dataSnapshot(w);
    run(w, rewireOnly, 120);
    assert.deepEqual(nodePositions(w), at);
    assert.notEqual(dataSnapshot(w), before);

    const forceOnly: DiagramConfig = { ...rewireOnly, systems: [{ id: "force", params: {} }] };
    const v = build(forceOnly, bounds);
    const wiring = (x: World) => x.query(Connector).map((e) => x.get(e, Connector));
    const wired = wiring(v);
    run(v, forceOnly, 120);
    assert.deepEqual(wiring(v), wired);
    assert.equal(v.query(Life).length, 0);
  });

  it("follows a rule changed mid-run, in the same world", () => {
    const c = config({ count: 30, rules: chance(0), rewire: { formRate: CERTAIN, samples: 50 } });
    const w = build(c, bounds);
    const nodes = w.query(Node);
    run(w, c, 30);
    assert.equal(connectors(w), 0);
    run(w, { ...c, rules: chance(1) }, 30);
    assert.ok(connectors(w) > 0);
    assert.deepEqual(w.query(Node), nodes);
  });
});

describe("rewire's work", () => {
  // A rule that counts its prepares and scores, registered for these tests only.
  const counts = { prepares: 0, scores: 0 };
  const counting: ConnectionRule<Record<string, unknown>> = {
    id: "test-counting",
    label: "Counting",
    defaults: { p: 0.01 },
    needs: [Position],
    prepare(_world, { p }) {
      counts.prepares++;
      return () => {
        counts.scores++;
        return p as number;
      };
    },
  };
  rules[counting.id] = counting;
  after(() => delete rules[counting.id]);

  const n = 200;
  const samples = 50;
  const rebuildEvery = 10;
  const slots: Slot[] = [{ id: counting.id, params: {} }];
  const c = config({ count: n, rules: slots, rewire: { samples, rebuildEvery, formRate: 20, breakRate: 20 } });

  it("scores at most `samples` pairs a tick, never all n²", () => {
    const w = build(c, bounds);
    for (let t = 0; t < 60; t++) {
      counts.scores = 0;
      step(w, c, TICK);
      assert.ok(counts.scores <= samples, `tick ${t}: ${counts.scores} scores`);
    }
    assert.ok(samples < (n * (n - 1)) / 2);
  });

  it("prepares the rules once every rebuildEvery ticks", () => {
    const w = build(c, bounds);
    counts.prepares = 0;
    run(w, c, 3 * rebuildEvery);
    assert.equal(counts.prepares, 3);
  });

  it("prepares again as soon as the rules change", () => {
    const w = build(c, bounds);
    run(w, c, 2);
    counts.prepares = 0;
    run(w, { ...c, rules: [{ id: counting.id, params: { p: 0.02 } }] }, 1);
    assert.equal(counts.prepares, 1);
  });
});
