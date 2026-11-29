# Diagen source

Everything is an entity and every step is a system. Nodes and connectors are
both entities; generators, rules, styles and tick systems are functions over
the world.

| File | What it holds |
|---|---|
| `ecs.ts` | `World`, `defineComponent`, `defineTag`. One `Map` per component; `query` returns ascending ids. |
| `components.ts` | Every component. Data components (`Colour`, `Weight`, `Label`) are written by generators and rules; look components (`NodeShape`, `Fill`, `Stroke`, …) only by styles. |
| `graph.ts` | `connect`, `disconnect`, `removeNode`, `connectorsOf`. At most one connector per node pair, in either direction. |
| `rng.ts` | `mulberry32` and `fork(seed, label)`, so each phase and slot draws from its own seeded stream. |
| `pipeline.ts` | The contracts (`Ctx`, `NodeGenerator`, `ConnectionRule`, `Style`, `TickSystem`, `DiagramConfig`), `build(config, bounds)`, `connectAll`, and `step(world, config, dt)` for live mode. |
| `generators/` | One file per generator; `index.ts` is the registry. |
| `rules/` | One file per rule; `index.ts` is the registry, `prepareRule` and the union of slots. |
| `styles.ts` | The styles and their registry. |
| `systems/` | Tick systems, one per file; `index.ts` is the registry. `force.ts` is the force layout. |
| `clock.ts` | The fixed timestep: `TICK`, and `ticksFor`, which turns a frame's real time into at most 4 ticks. |
| `draw.ts` | `drawList(world)`: the world as a plain list of shapes, the renderer's only input. |
| `svg-renderer.tsx` | Draws a draw list as SVG. |
| `svg-batch.ts` | `batch(items)`: merges runs of same-styled lines and dots into single paths, so live mode redraws a few elements instead of thousands. |
| `testing.ts` | Snapshot and hash helpers for the tests. |
| `index.tsx` | The sketch: dials, stage size, the renderer. |

Tests sit beside the code (`*.test.ts`) and run under `node:test`. The
registry tests (`generators/generators.test.ts`, `rules/rules.test.ts`,
`styles.test.ts`) loop over every entry, so a new generator, rule or style is
covered by registering it.

A rule lists the data components it reads in `needs`; `prepareRule` makes any
node missing one score 0, so a rule never has to check for itself.

Live mode builds once, then calls `step` on that same world, a fixed tick at a
time. `step` runs each system in `config.systems` with the world's own tick
stream, forked from `fork(seed, 'tick')` when `build` made it. Real frame time
only decides how many ticks to run (`clock.ts`), never how long one is.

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

**Run**:
A live world's ticks, counted from tick 0, the world `build` made. Restarting
or changing anything `build` reads starts a new run. The same config gives the
same run.

**Look component**:
A component that says how an entity is drawn: its shape, fill or stroke. Only
styles write these.
_Avoid_: style component
