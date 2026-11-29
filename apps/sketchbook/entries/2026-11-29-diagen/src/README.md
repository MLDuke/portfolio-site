# Diagen source

Everything is an entity and every step is a system. Nodes and connectors are
both entities; generators, rules, styles and tick systems are functions over
the world.

| File | What it holds |
|---|---|
| `ecs.ts` | `World`, `defineComponent`, `defineTag`. One `Map` per component; `query` returns ascending ids. |
| `components.ts` | Every component. Data components (`Colour`, `Weight`, `Label`) are written by generators and rules; look components (`NodeShape`, `Fill`, `Stroke`, `Caption`, …) only by styles. |
| `graph.ts` | `connect`, `disconnect`, `removeNode`, `connectorsOf`. At most one connector per node pair, in either direction. |
| `rng.ts` | `mulberry32` and `fork(seed, label)`, so each phase and slot draws from its own seeded stream. |
| `pipeline.ts` | The contracts (`Ctx`, `NodeGenerator`, `ConnectionRule`, `Style`, `DiagramConfig`), `build(config, bounds)` and `connectAll`. |
| `generators/` | One file per generator (`scatter`, `poisson-disk`, `jittered-grid`); `index.ts` is the registry. |
| `generator-slots.ts` | The generator slots' dials (fixed folders: a toggle, a generator select, each generator's params) and `generatorSlots`, which turns their values into config slots. |
| `rules/` | One file per rule; `index.ts` is the registry, `prepareRule` and the union of slots. |
| `styles.ts` | The styles (network, curved network, diagram), their registry, and `restyle`, which swaps a built world's look in place. |
| `draw.ts` | `drawList(world)`: the world as a plain list of shapes (circles, lines, curves, elbow paths, boxes, text), the renderer's only input. |
| `svg-renderer.tsx` | Draws a draw list as SVG. |
| `testing.ts` | Snapshot and hash helpers for the tests. |
| `index.tsx` | The sketch: dials, stage size, the renderer. |

Tests sit beside the code (`*.test.ts`) and run under `node:test`. The
registry tests (`generators/generators.test.ts`, `rules/rules.test.ts`,
`styles.test.ts`) loop over every entry, so a new generator, rule or style is
covered by registering it.

A rule lists the data components it reads in `needs`; `prepareRule` makes any
node missing one score 0, so a rule never has to check for itself.

## Language

**Score**:
The chance, from 0 to 1, that a rule gives for two nodes being connected. It
belongs to the unordered pair, so it's the same whichever node comes first.
_Avoid_: weight, probability (for this)

**Data component**:
A component that says what an entity is or where it is: its position, colour,
weight, label, origin or life. Generators, rules and tick systems write these.

**Tick**:
One fixed-length step of live mode's simulation. A run is defined by its ticks,
so tick N is the same on any machine, however fast it draws.
_Avoid_: frame (that's one redraw of the screen, which may run several ticks or none)

**Slot**:
One of a fixed number of places in the config where a generator or rule goes,
with its params and an on/off switch. A slot's number never changes, so its
stream and its `Origin` (`gen:0` is slot 1) don't either.

**Look component**:
A component that says how an entity is drawn: its shape, fill, stroke or
caption. Only styles write these.
_Avoid_: style component

**Caption**:
The text a box node shows, with its colour swatch. A style derives it from the
node's `Label` and `Colour`, or generates one (`N12`) when there's no `Label`.
It's a look, so the node's data never changes.
_Avoid_: label (that's the data the caption is made from)

**Elbow**:
A connector drawn as three straight runs at right angles, turning at the
midpoint. It runs first along whichever axis its ends are further apart on.

## Decisions

**A slot that's off stays in the list.** `build()` forks each generator slot's
stream, and tags its nodes' `Origin`, from the slot's index in
`config.generators`. If slots that are off were filtered out first, turning
slot 2 off would make slot 3 the second slot: it would draw from slot 2's
stream and every one of its nodes would move. So `Slot` has an `enabled` flag,
and a slot with `enabled: false` keeps its index and places nothing.
`pipeline.test.ts` checks that turning slot 2 on, or changing its params, moves
neither slot 1's nodes nor slot 3's.
