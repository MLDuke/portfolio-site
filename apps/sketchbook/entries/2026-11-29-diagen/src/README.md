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
