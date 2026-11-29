// Diagen: a diagram generator built on a small ECS. Nodes and connectors are
// both entities (components.ts); generators place nodes, rules score which
// pairs connect, styles decide how both are drawn.
//
// This is the scaffold (MDU-84): the ECS core exists and is tested, but nothing
// renders yet. The first picture lands with the first slice (MDU-85). Until
// then the stage builds a tiny world, so the core is exercised in the browser
// too, and reports what's in it.
//
// Colours are literals that assume the dark stage.

import { Connector, Node } from "./components.ts";
import { World } from "./ecs.ts";
import { connect } from "./graph.ts";

function demoWorld(): World {
  const world = new World();
  const ring = Array.from({ length: 6 }, () => {
    const e = world.spawn();
    world.add(e, Node);
    return e;
  });
  ring.forEach((e, i) => connect(world, e, ring[(i + 1) % ring.length]));
  return world;
}

export default function Diagen() {
  const world = demoWorld();
  const nodeCount = world.query(Node).length;
  const connectorCount = world.query(Connector).length;

  return (
    <div style={{ fontFamily: "ui-monospace, monospace", fontSize: 13, lineHeight: 1.6, color: "#9aa3b2" }}>
      <div style={{ color: "#e6e8ec" }}>Diagen</div>
      <div>
        ECS core ready: {nodeCount} nodes, {connectorCount} connectors.
      </div>
      <div>Rendering arrives with the first slice.</div>
    </div>
  );
}
