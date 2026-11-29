// Every component Diagen uses, in one place. Not all are used yet.
//
// Data components say what a thing is; generators and rules write only these.
// Look components say how it's drawn; only styles write these. Keeping the two
// apart is what lets one graph render as a network or as a diagram.

import { defineComponent, defineTag } from "./ecs.ts";
import type { Entity } from "./ecs.ts";

export interface Vec2 {
  x: number;
  y: number;
}

/** sRGB, each channel 0–255. */
export interface Rgb {
  r: number;
  g: number;
  b: number;
}

// Identity

/** Marks an entity as a node. */
export const Node = defineTag("Node");

/**
 * Marks an entity as a connector between two nodes. Create and remove
 * connectors with graph.ts, not directly, so its pair index stays right.
 */
export const Connector = defineComponent<{ from: Entity; to: Entity }>("Connector");

/** Which generator slot or rule made the entity, e.g. 'gen:0' or 'rule:1'. */
export const Origin = defineComponent<{ by: string }>("Origin");

// Spatial

export const Position = defineComponent<Vec2>("Position");
export const Velocity = defineComponent<Vec2>("Velocity");

/** Excluded from forces in live mode. */
export const Pinned = defineTag("Pinned");

// Data

export const Colour = defineComponent<Rgb>("Colour");

/** A strength in [0, 1]: a palette colour's share, or a connector's similarity. */
export const Weight = defineComponent<{ value: number }>("Weight");

export const Label = defineComponent<{ text: string }>("Label");

// Lifecycle (live mode)

export type LifeState = "forming" | "alive" | "breaking";

/**
 * A connector's lifecycle, written by rewiring: forming (fading in), alive,
 * then breaking (fading out, then despawned). `age` is in seconds since the
 * state began; `fade`, 0–1, is how visible it is now and multiplies its alpha.
 * A connector without Life counts as alive, at full alpha.
 */
export const Life = defineComponent<{ age: number; state: LifeState; fade: number }>("Life");

// Look

export type NodeShapeKind = "dot" | "ring" | "box";
export const NodeShape = defineComponent<{ kind: NodeShapeKind; size: number }>("NodeShape");

export type ConnectorShapeKind = "straight" | "curve" | "elbow";
export const ConnectorShape = defineComponent<{ kind: ConnectorShapeKind }>("ConnectorShape");

/** CSS colour strings, so any renderer (SVG now, Canvas later) can use them as-is. */
export const Fill = defineComponent<{ colour: string }>("Fill");
export const Stroke = defineComponent<{ colour: string; width: number; dash?: number[] }>("Stroke");

/**
 * The text drawn inside a box node, at `size` px in `colour`, with an
 * optional colour swatch beside it. A style derives it from Label and Colour,
 * so the label shown is a look choice and the node's data stays as it was.
 */
export const Caption = defineComponent<{ text: string; size: number; colour: string; swatch?: string }>(
  "Caption",
);

// The two kinds, as lists, so tests can check who writes what. Node and
// Connector count as data: they say what an entity is.

export const dataComponents = [
  Node,
  Connector,
  Origin,
  Position,
  Velocity,
  Pinned,
  Colour,
  Weight,
  Label,
  Life,
] as const;

export const lookComponents = [NodeShape, ConnectorShape, Fill, Stroke, Caption] as const;
