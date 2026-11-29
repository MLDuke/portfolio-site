// Styles turn data components into look components. They are the only code
// that writes NodeShape, ConnectorShape, Fill or Stroke, and they never touch
// Position or any other data component.
//
// Colours are literals that assume the dark stage.

import {
  Caption,
  Colour,
  Connector,
  ConnectorShape,
  Fill,
  Label,
  lookComponents,
  Node,
  NodeShape,
  Stroke,
  Weight,
} from "./components.ts";
import type { World } from "./ecs.ts";
import type { Style } from "./pipeline.ts";

/**
 * A dot's diameter. A node with a Weight (a palette colour's share) is sized
 * by it, area in proportion, from DOT up to DOT + WEIGHT_SIZE at the whole
 * image; any other node is DOT.
 */
const DOT = 5;
const WEIGHT_SIZE = 60;
export const dotSize = (weight: number | undefined) =>
  weight === undefined ? DOT : DOT + WEIGHT_SIZE * Math.sqrt(Math.min(1, Math.max(0, weight)));

/** A generative network: small dots joined by thin straight lines. */
export const network: Style = {
  id: "network",
  label: "Network",
  apply(world) {
    for (const n of world.query(Node)) {
      const c = world.get(n, Colour);
      world.add(n, NodeShape, { kind: "dot", size: dotSize(world.get(n, Weight)?.value) });
      world.add(n, Fill, { colour: c ? `rgb(${c.r} ${c.g} ${c.b})` : "#e6e8ec" });
    }
    for (const c of world.query(Connector)) {
      world.add(c, ConnectorShape, { kind: "straight" });
      world.add(c, Stroke, { colour: "#6b7385", width: 0.75 });
    }
  },
};

/** The network, with each connector bowed into a curve instead of a straight line. */
export const networkCurved: Style = {
  id: "network-curved",
  label: "Network, curved",
  apply(world) {
    network.apply(world);
    for (const c of world.query(Connector)) world.add(c, ConnectorShape, { kind: "curve" });
  },
};

/**
 * A technical diagram: labelled boxes joined by elbows. A node's Colour shows
 * as a swatch inside its box; a node with no Label is captioned by its id.
 */
export const diagram: Style = {
  id: "diagram",
  label: "Diagram",
  apply(world) {
    for (const n of world.query(Node)) {
      const c = world.get(n, Colour);
      world.add(n, NodeShape, { kind: "box", size: 16 });
      world.add(n, Fill, { colour: "#1b1f27" });
      world.add(n, Stroke, { colour: "#4b5363", width: 1 });
      world.add(n, Caption, {
        text: world.get(n, Label)?.text ?? `N${n}`,
        size: 9,
        colour: "#d7dbe2",
        ...(c && { swatch: `rgb(${c.r} ${c.g} ${c.b})` }),
      });
    }
    for (const c of world.query(Connector)) {
      world.add(c, ConnectorShape, { kind: "elbow" });
      world.add(c, Stroke, { colour: "#596173", width: 1 });
    }
  },
};

export const styles: Record<string, Style> = {
  [network.id]: network,
  [networkCurved.id]: networkCurved,
  [diagram.id]: diagram,
};

/**
 * Swaps a built world's look for another style's, in place. Every look
 * component goes first, so nothing from the old style lingers; data
 * components are never touched, so no node moves and no connection changes.
 */
export function restyle(world: World, id: string): World {
  const style = styles[id];
  if (!style) throw new Error(`restyle: no style "${id}"`);
  for (const c of lookComponents) for (const e of world.query(c)) world.remove(e, c);
  style.apply(world);
  return world;
}
