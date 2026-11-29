// Styles turn data components into look components. They are the only code
// that writes NodeShape, ConnectorShape, Fill or Stroke, and they never touch
// Position or any other data component.
//
// Colours are literals that assume the dark stage.

import { Colour, Connector, ConnectorShape, Fill, Node, NodeShape, Stroke } from "./components.ts";
import type { Style } from "./pipeline.ts";

/** A generative network: small dots joined by thin straight lines. */
export const network: Style = {
  id: "network",
  label: "Network",
  apply(world) {
    for (const n of world.query(Node)) {
      const c = world.get(n, Colour);
      world.add(n, NodeShape, { kind: "dot", size: 5 });
      world.add(n, Fill, { colour: c ? `rgb(${c.r} ${c.g} ${c.b})` : "#e6e8ec" });
    }
    for (const c of world.query(Connector)) {
      world.add(c, ConnectorShape, { kind: "straight" });
      world.add(c, Stroke, { colour: "#6b7385", width: 0.75 });
    }
  },
};

export const styles: Record<string, Style> = {
  [network.id]: network,
};
