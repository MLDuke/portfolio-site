// The force layout: live mode's first tick system. Connectors pull their nodes
// together like springs, every pair of nodes pushes apart, and everything
// drifts toward the centre of the bounds. Damping bleeds the energy away, so
// the diagram settles.
//
// One step is one tick of length dt, integrated with semi-implicit Euler:
// forces change Velocity, then Velocity moves Position. Positions are mutated
// in place. Nodes with Pinned still push and pull on others but never move.
//
// Repulsion checks every pair, O(n²), which is fine for the 500 nodes live
// mode allows. Distances are clamped below MIN_DISTANCE so forces stay finite.

import { Connector, Node, Pinned, Position, Velocity, Weight } from "../components.ts";
import type { Entity, World } from "../ecs.ts";
import type { Bounds, TickSystem } from "../pipeline.ts";

// A type, not an interface, so it fits the registry's Record<string, unknown>.
export type ForceParams = {
  /** A connector's rest length in px, at Weight 1. */
  springLength: number;
  /** Spring stiffness, per s², at Weight 1. */
  springStrength: number;
  /** Push between every pair of nodes: px³/s², falling off with distance². */
  repulsion: number;
  /** Pull toward the centre of the bounds, per s². */
  centrePull: number;
  /** Fraction of velocity lost per second is 1 − e^(−damping). */
  damping: number;
};

/** Below this, two nodes are treated as this far apart. */
export const MIN_DISTANCE = 4;

export const forceDefaults: ForceParams = {
  springLength: 40,
  springStrength: 4,
  repulsion: 20000,
  centrePull: 0.3,
  damping: 4,
};

/**
 * A connector's weight, defaulting to 1. Stiffness scales with it and rest
 * length with 2 − weight, so a strong tie is short and stiff and a weak one
 * long and loose, up to twice springLength.
 */
function springOf(world: World, c: Entity, p: ForceParams) {
  const w = world.get(c, Weight)?.value ?? 1;
  return { k: p.springStrength * w, rest: p.springLength * (2 - w) };
}

export const force: TickSystem<ForceParams> = {
  id: "force",
  label: "Force layout",
  defaults: forceDefaults,
  step(world, p, dt, { bounds }) {
    const nodes = world.query(Node, Position);
    const n = nodes.length;
    const index = new Map<Entity, number>();
    const xs = new Float64Array(n);
    const ys = new Float64Array(n);
    const fx = new Float64Array(n);
    const fy = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const pos = world.get(nodes[i], Position)!;
      index.set(nodes[i], i);
      xs[i] = pos.x;
      ys[i] = pos.y;
    }

    // Repulsion, every unordered pair once.
    const min2 = MIN_DISTANCE * MIN_DISTANCE;
    for (let i = 0; i < n; i++) {
      for (let j = i + 1; j < n; j++) {
        const dx = xs[i] - xs[j];
        const dy = ys[i] - ys[j];
        // Two nodes on the same spot have no direction: leave them be. Any
        // other force will part them.
        if (dx === 0 && dy === 0) continue;
        const d2 = Math.max(dx * dx + dy * dy, min2);
        const d = Math.sqrt(d2);
        const f = p.repulsion / d2 / d;
        fx[i] += dx * f;
        fy[i] += dy * f;
        fx[j] -= dx * f;
        fy[j] -= dy * f;
      }
    }

    // Springs, one per connector.
    for (const c of world.query(Connector)) {
      const { from, to } = world.get(c, Connector)!;
      const a = index.get(from);
      const b = index.get(to);
      if (a === undefined || b === undefined) continue;
      const dx = xs[b] - xs[a];
      const dy = ys[b] - ys[a];
      const d = Math.max(Math.sqrt(dx * dx + dy * dy), MIN_DISTANCE);
      const { k, rest } = springOf(world, c, p);
      const f = (k * (d - rest)) / d;
      fx[a] += dx * f;
      fy[a] += dy * f;
      fx[b] -= dx * f;
      fy[b] -= dy * f;
    }

    // Centre pull, then integrate everything that isn't pinned.
    const cx = bounds.width / 2;
    const cy = bounds.height / 2;
    const keep = Math.exp(-p.damping * dt);
    for (let i = 0; i < n; i++) {
      const e = nodes[i];
      if (world.has(e, Pinned)) continue;
      let v = world.get(e, Velocity);
      if (!v) {
        v = { x: 0, y: 0 };
        world.add(e, Velocity, v);
      }
      v.x = (v.x + (fx[i] - p.centrePull * (xs[i] - cx)) * dt) * keep;
      v.y = (v.y + (fy[i] - p.centrePull * (ys[i] - cy)) * dt) * keep;
      const pos = world.get(e, Position)!;
      pos.x = clampAxis(pos.x + v.x * dt, bounds.width, v, "x");
      pos.y = clampAxis(pos.y + v.y * dt, bounds.height, v, "y");
    }
  },
};

/** Keeps a node inside [0, size] on one axis, stopping it at the wall. */
function clampAxis(at: number, size: number, v: { x: number; y: number }, axis: "x" | "y"): number {
  if (at < 0) {
    v[axis] = 0;
    return 0;
  }
  if (at > size) {
    v[axis] = 0;
    return size;
  }
  return at;
}

/**
 * The layout's total energy: kinetic, plus the potential of every spring,
 * every repelling pair and the centre pull. Damping should only ever take it
 * down. For tests and tuning; the sketch doesn't call it.
 */
export function energy(world: World, p: ForceParams, bounds: Bounds): number {
  const nodes = world.query(Node, Position);
  const pos = nodes.map((e) => world.get(e, Position)!);
  let total = 0;

  for (const e of nodes) {
    const v = world.get(e, Velocity);
    if (v) total += 0.5 * (v.x * v.x + v.y * v.y);
  }
  for (let i = 0; i < pos.length; i++) {
    for (let j = i + 1; j < pos.length; j++) {
      const d = Math.max(Math.hypot(pos[i].x - pos[j].x, pos[i].y - pos[j].y), MIN_DISTANCE);
      total += p.repulsion / d;
    }
  }
  const at = new Map(nodes.map((e, i) => [e, pos[i]]));
  for (const c of world.query(Connector)) {
    const { from, to } = world.get(c, Connector)!;
    const a = at.get(from);
    const b = at.get(to);
    if (!a || !b) continue;
    const { k, rest } = springOf(world, c, p);
    const stretch = Math.hypot(a.x - b.x, a.y - b.y) - rest;
    total += 0.5 * k * stretch * stretch;
  }
  const cx = bounds.width / 2;
  const cy = bounds.height / 2;
  for (const q of pos) total += 0.5 * p.centrePull * ((q.x - cx) ** 2 + (q.y - cy) ** 2);
  return total;
}
