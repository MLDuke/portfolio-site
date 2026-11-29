// Rewiring: live mode's second tick system. Connections form and break as the
// run goes on, scored by the same rules that made the static diagram.
//
// Each tick samples `samples` random node pairs, never all n²:
//   - an unconnected pair forms a connector with chance formRate · score · dt;
//   - an alive connector breaks with chance breakRate · (1 − score) · dt.
// So the pairs the rules favour last, and with formRate = breakRate the network
// drifts toward the density the static build gives. The force layout keeps
// moving nodes, so distance-based scores keep changing and the network rewires
// itself as it settles.
//
// A new connector starts `forming` and fades in over fadeIn seconds, then is
// `alive`. A broken one is `breaking`: it fades out over fadeOut seconds and is
// then despawned. A pair whose connector is forming or breaking isn't scored
// until that's over, so it can't flicker. Connectors from build() have no Life,
// which counts as alive.
//
// The rules are prepared once, then again whenever the rule slots change and
// every rebuildEvery ticks, so k-nearest's neighbour sets follow moving nodes.
// Every random number comes from the run's tick stream, so a run replays.

import { Life, Node, Origin } from "../components.ts";
import type { World } from "../ecs.ts";
import { connect, connectorBetween, disconnect } from "../graph.ts";
import type { Slot, TickSystem } from "../pipeline.ts";
import type { SlotScorer } from "../rules/index.ts";
import { scoreSlots, slotScorers } from "../rules/index.ts";

// A type, not an interface, so it fits the registry's Record<string, unknown>.
export type RewireParams = {
  /** Forming chance per second, for a sampled unconnected pair at score 1. */
  formRate: number;
  /** Breaking chance per second, for a sampled alive connector at score 0. */
  breakRate: number;
  /** Node pairs sampled per tick. */
  samples: number;
  /** Seconds a new connector takes to fade in. */
  fadeIn: number;
  /** Seconds a broken connector takes to fade out before it's despawned. */
  fadeOut: number;
  /** Ticks between re-preparing the rules, so their scores follow moving nodes. */
  rebuildEvery: number;
};

export const rewireDefaults: RewireParams = {
  formRate: 4,
  breakRate: 4,
  samples: 200,
  fadeIn: 0.6,
  fadeOut: 0.6,
  rebuildEvery: 30,
};

// Accumulated dt can land a hair under a fade's length; this lets it count.
const EPSILON = 1e-9;

// Per world: the prepared rule slots, the slots they were prepared from (as a
// string), and the ticks since. Also how many connectors rewiring has formed.
interface State {
  key: string;
  slots: SlotScorer[];
  ticks: number;
  formed: number;
}

const states = new WeakMap<World, State>();

/** The rule slots, prepared: fresh when they've changed or rebuildEvery ticks have passed. */
function prepared(world: World, rules: Slot[], every: number): SlotScorer[] {
  const key = JSON.stringify(rules);
  let state = states.get(world);
  if (!state || state.key !== key || state.ticks >= Math.max(1, Math.round(every))) {
    state = { key, slots: slotScorers(world, rules), ticks: 0, formed: state?.formed ?? 0 };
    states.set(world, state);
  }
  state.ticks++;
  return state.slots;
}

/** Ages every connector with Life by dt: fades, finishes forming, despawns the broken. */
function age(world: World, p: RewireParams, dt: number): void {
  for (const c of world.query(Life)) {
    const life = world.get(c, Life)!;
    life.age += dt;
    if (life.state === "forming") {
      if (life.age >= p.fadeIn - EPSILON) {
        life.state = "alive";
        life.age = 0;
        life.fade = 1;
      } else {
        life.fade = life.age / p.fadeIn;
      }
    } else if (life.state === "breaking") {
      if (life.age >= p.fadeOut - EPSILON) disconnect(world, c);
      else life.fade = 1 - life.age / p.fadeOut;
    }
  }
}

export const rewire: TickSystem<RewireParams> = {
  id: "rewire",
  label: "Rewiring",
  defaults: rewireDefaults,
  step(world, p, dt, { rng, rules }) {
    age(world, p, dt);

    const nodes = world.query(Node);
    const n = nodes.length;
    const samples = Math.max(0, Math.round(p.samples));
    if (n < 2 || samples === 0) return;
    const slots = prepared(world, rules, p.rebuildEvery);
    const state = states.get(world)!;

    for (let s = 0; s < samples; s++) {
      // Three draws per sample whatever happens, so which pairs get sampled
      // never depends on the rates or the scores.
      const i = Math.floor(rng() * n);
      let j = Math.floor(rng() * (n - 1));
      if (j >= i) j++;
      const roll = rng();
      const a = Math.min(nodes[i], nodes[j]);
      const b = Math.max(nodes[i], nodes[j]);

      const c = connectorBetween(world, a, b);
      if (c === undefined) {
        const { score, strongest } = scoreSlots(slots, a, b);
        if (roll < p.formRate * score * dt) {
          const made = connect(world, a, b);
          world.add(made, Origin, { by: `rule:${strongest}` });
          world.add(made, Life, { age: 0, state: "forming", fade: p.fadeIn > 0 ? 0 : 1 });
          state.formed++;
        }
        continue;
      }

      const life = world.get(c, Life);
      if (life && life.state !== "alive") continue;
      const { score } = scoreSlots(slots, a, b);
      if (roll < p.breakRate * (1 - score) * dt) {
        world.add(c, Life, { age: 0, state: "breaking", fade: 1 });
      }
    }
  },
};

/**
 * How many connectors rewiring has formed in this world so far. The sketch
 * watches it to give new connectors a look, which a tick system can't write.
 */
export function connectorsFormed(world: World): number {
  return states.get(world)?.formed ?? 0;
}
