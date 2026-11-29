import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { Caption, ConnectorShape, Fill, Node, NodeShape, Position, Stroke } from "./components.ts";
import { CHAR_WIDTH, drawList, elbow } from "./draw.ts";
import { World } from "./ecs.ts";
import { connect } from "./graph.ts";
import type { DiagramConfig } from "./pipeline.ts";
import { build } from "./pipeline.ts";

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

describe("drawList connector shapes", () => {
  function pair(kind: "curve" | "elbow", b = { x: 40, y: 10 }) {
    const w = new World();
    const c = connect(w, node(w, 0, 0, false), node(w, b.x, b.y, false));
    w.add(c, ConnectorShape, { kind });
    w.add(c, Stroke, { colour: "#888", width: 1 });
    return drawList(w);
  }

  it("draws an elbow as a path through the midpoint", () => {
    assert.deepEqual(pair("elbow"), [
      {
        kind: "path",
        points: [
          { x: 0, y: 0 },
          { x: 20, y: 0 },
          { x: 20, y: 10 },
          { x: 40, y: 10 },
        ],
        stroke: "#888",
        width: 1,
        alpha: 1,
      },
    ]);
  });

  it("draws a curve bowed off the straight line, with its ends on the nodes", () => {
    const [item] = pair("curve");
    assert.equal(item.kind, "curve");
    if (item.kind !== "curve") return;
    assert.deepEqual([item.x1, item.y1, item.x2, item.y2], [0, 0, 40, 10]);
    // The control point is off the line from (0, 0) to (40, 10).
    assert.notEqual(item.cy, item.cx * (10 / 40));
  });
});

describe("elbow", () => {
  it("goes horizontal first when the ends are further apart across", () => {
    assert.deepEqual(elbow({ x: 0, y: 0 }, { x: 30, y: 10 }), [
      { x: 0, y: 0 },
      { x: 15, y: 0 },
      { x: 15, y: 10 },
      { x: 30, y: 10 },
    ]);
  });

  it("goes vertical first when the ends are further apart down", () => {
    assert.deepEqual(elbow({ x: 0, y: 0 }, { x: 10, y: 30 }), [
      { x: 0, y: 0 },
      { x: 0, y: 15 },
      { x: 10, y: 15 },
      { x: 10, y: 30 },
    ]);
  });
});

describe("drawList boxes", () => {
  function boxed(caption?: { text: string; size: number; colour: string; swatch?: string }) {
    const w = new World();
    const n = node(w, 100, 50, false);
    w.add(n, NodeShape, { kind: "box", size: 20 });
    w.add(n, Fill, { colour: "#111" });
    w.add(n, Stroke, { colour: "#444", width: 1 });
    if (caption) w.add(n, Caption, caption);
    return drawList(w);
  }

  it("draws a box, then its swatch, then its text, centred on the node", () => {
    const items = boxed({ text: "N1", size: 10, colour: "#ddd", swatch: "rgb(255 0 0)" });
    assert.deepEqual(
      items.map((i) => i.kind),
      ["rect", "rect", "text"],
    );
    const [box, swatch, text] = items;
    if (box.kind !== "rect" || swatch.kind !== "rect" || text.kind !== "text") return;
    assert.equal(box.x + box.w / 2, 100);
    assert.equal(box.y + box.h / 2, 50);
    assert.deepEqual(box.stroke, { colour: "#444", width: 1 });
    assert.equal(swatch.fill, "rgb(255 0 0)");
    assert.deepEqual([text.text, text.y, text.fill], ["N1", 50, "#ddd"]);
    // The text starts after the swatch and ends inside the box.
    assert.ok(text.x > swatch.x + swatch.w);
    assert.ok(text.x + 2 * 10 * CHAR_WIDTH < box.x + box.w);
  });

  it("widens with longer text", () => {
    const short = boxed({ text: "A", size: 10, colour: "#ddd" })[0];
    const long = boxed({ text: "A longer label", size: 10, colour: "#ddd" })[0];
    if (short.kind !== "rect" || long.kind !== "rect") return assert.fail();
    assert.ok(long.w > short.w);
  });

  it("is a bare square without a caption", () => {
    assert.deepEqual(boxed(), [
      { kind: "rect", x: 90, y: 40, w: 20, h: 20, r: 3, fill: "#111", stroke: { colour: "#444", width: 1 } },
    ]);
  });
});

describe("drawList by style", () => {
  const kinds = (style: string) => {
    const config: DiagramConfig = {
      seed: 4,
      generators: [{ id: "scatter", params: { count: 20 } }],
      rules: [{ id: "random-chance", params: { p: 0.3 } }],
      style,
    };
    return new Set(drawList(build(config, { width: 400, height: 300 })).map((i) => i.kind));
  };

  it("draws the network as circles and lines", () => {
    assert.deepEqual([...kinds("network")].sort(), ["circle", "line"]);
  });

  it("draws the curved network as circles and curves", () => {
    assert.deepEqual([...kinds("network-curved")].sort(), ["circle", "curve"]);
  });

  it("draws the diagram as boxes, text and elbow paths", () => {
    assert.deepEqual([...kinds("diagram")].sort(), ["path", "rect", "text"]);
  });
});
