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
| `index.tsx` | The sketch. A placeholder until the first slice renders. |

Tests sit beside the code (`*.test.ts`) and run under `node:test`.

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

**Look component**:
A component that says how an entity is drawn: its shape, fill or stroke. Only
styles write these.
_Avoid_: style component
