import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { ConnectorShape, Fill, Node, NodeShape, Position, Stroke } from "./components.ts";
import { drawList } from "./draw.ts";
import { World } from "./ecs.ts";
import { connect } from "./graph.ts";

function node(w: World, x: number, y: number, look = true) {
  const n = w.spawn();
  w.add(n, Node);
  w.add(n, Position, { x, y });
  if (look) {
    w.add(n, NodeShape, { kind: "dot", size: 6 });
    w.add(n, Fill, { colour: "#fff" });
  }
  return n;
}

describe("drawList", () => {
  it("emits connectors as lines, then nodes as circles", () => {
    const w = new World();
    const a = node(w, 10, 20);
    const b = node(w, 30, 40);
    const c = connect(w, a, b);
    w.add(c, ConnectorShape, { kind: "straight" });
    w.add(c, Stroke, { colour: "#888", width: 1.5 });

    assert.deepEqual(drawList(w), [
      { kind: "line", x1: 10, y1: 20, x2: 30, y2: 40, stroke: "#888", width: 1.5, alpha: 1 },
      { kind: "circle", x: 10, y: 20, r: 3, fill: "#fff" },
      { kind: "circle", x: 30, y: 40, r: 3, fill: "#fff" },
    ]);
  });

  it("skips anything without a look", () => {
    const w = new World();
    const a = node(w, 0, 0);
    const b = node(w, 5, 5, false);
    connect(w, a, b);
    assert.deepEqual(drawList(w), [{ kind: "circle", x: 0, y: 0, r: 3, fill: "#fff" }]);
  });

  it("is empty for an empty world", () => {
    assert.deepEqual(drawList(new World()), []);
  });

  it("follows a node that moves", () => {
    const w = new World();
    const a = node(w, 0, 0);
    w.get(a, Position)!.x = 9;
    assert.deepEqual(drawList(w), [{ kind: "circle", x: 9, y: 0, r: 3, fill: "#fff" }]);
  });
});
