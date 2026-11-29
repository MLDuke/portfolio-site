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
| `pipeline.ts` | The contracts (`Ctx`, `NodeGenerator`, `ConnectionRule`, `Style`, `TickSystem`, `DiagramConfig`), `build(config, bounds)` (with `maxNodes`, live mode's node cap), `nodesPlaced`, `connectAll`, and `step(world, config, dt)` for live mode. |
| `generators/` | One file per generator (`scatter`, `poisson-disk`, `jittered-grid`, `image-pixels`, `image-palette`); `index.ts` is the registry. `points.ts` is the point placement (random, Poisson, grid) they share. |
| `image.ts` | `ImageSource`, the source image as decoded pixels, and plain maths over it: `fitContain`, pixel lookup, luminance. |
| `image-input.tsx` | `useImageInput`: loads the source image (the default, a drop on the stage, or "Choose image") and decodes it in memory, with an object URL to draw it. Copied from Dot raster's. |
| `example.png` | The default source image, Dot raster's eyes photo, copied in. |
| `generator-slots.ts` | The generator slots' dials (fixed folders: a toggle, a generator select, each generator's params) and `generatorSlots`, which turns their values into config slots. |
| `rules/` | One file per rule; `index.ts` is the registry, `prepareRule`, the union of slots (`combinedScorer`, `slotScorers`, `union`) and `strongestSlot`. |
| `colour.ts` | sRGB ↔ OKLab, ΔE OK distance, and hex. The colour rule compares colours in OKLab. |
| `styles.ts` | The styles (network, curved network, diagram), their registry, and `restyle`, which swaps a built world's look in place. |
| `systems/` | Tick systems, one per file; `index.ts` is the registry. `force.ts` is the force layout; `rewire.ts` is rewiring, which forms and breaks connectors as the run goes. |
| `clock.ts` | The fixed timestep: `TICK`, and `ticksFor`, which turns a frame's real time into at most 4 ticks. |
| `draw.ts` | `drawList(world)`: the world as a plain list of shapes (circles, lines, curves, elbow paths, boxes, text), the renderer's only input. A connector's alpha is its `Life` fade. |
| `svg-renderer.tsx` | Draws a draw list as SVG, over an optional backdrop: the source image, while an image generator is in use. |
| `svg-batch.ts` | `batch(items)`: merges runs of same-styled lines and dots into single paths, so live mode redraws a few elements instead of thousands. Fading lines merge by alpha, rounded to 16 levels: one path per level. |
| `testing.ts` | Snapshot and hash helpers for the tests. |
| `rule-dials.ts` | The rule-slot dials: an enabled toggle, a rule select and the picked rule's params per slot, and reading them back as slots. |
| `index.tsx` | The sketch: dials, stage size, the renderer. |

Tests sit beside the code (`*.test.ts`) and run under `node:test`. The
registry tests (`generators/generators.test.ts`, `rules/rules.test.ts`,
`styles.test.ts`) loop over every entry, so a new generator, rule or style is
covered by registering it.

A rule lists the data components it reads in `needs`; `prepareRule` makes any
node missing one score 0, so a rule never has to check for itself.

Rule slots combine as a union, `1 − Π(1 − pᵢ)`: the chance that at least one
rule connects the pair. Each connector's `Origin` names the slot that gave it
the highest score (`rule:1`), ties going to the lower slot.

A slot switched off stays in the config with `enabled: false` (absent means
on); it isn't removed. So a slot's number is always its place in the list:
switching off the first slot leaves the second slot's connectors as `rule:1`.
Generator slots follow the same rule.

Live mode builds once, then calls `step` on that same world, a fixed tick at a
time. `step` runs each system in `config.systems` with the world's own tick
stream, forked from `fork(seed, 'tick')` when `build` made it. Real frame time
only decides how many ticks to run (`clock.ts`), never how long one is.

Rewiring samples `samples` random node pairs a tick, never all n². An
unconnected pair forms with chance `formRate · score · dt`; an alive connector
breaks with chance `breakRate · (1 − score) · dt`. It scores with
`config.rules` as passed to that tick, not the rules the world was built with,
so while rewiring is on the sketch changes a rule without rebuilding. It
prepares the rules again when they change and every `rebuildEvery` ticks, so
k-nearest follows moving nodes. A new connector's `Origin` is its strongest
slot, as at build time. A tick system can't write looks, so the sketch restyles
after any tick that formed a connector.

## Language

**Score**:
The chance, from 0 to 1, that a rule gives for two nodes being connected. It
belongs to the unordered pair, so it's the same whichever node comes first.
_Avoid_: weight, probability (for this)

**Data component**:
A component that says what an entity is or where it is: its position, colour,
weight, label, origin or life. Generators, rules and tick systems write these.

**Slot**:
One numbered place in the config for a generator or a rule, with its params
and an on/off switch. Its number is its place in the list, and doesn't change
when it, or any other slot, is switched off. The dials show slots from 1; the
config and `Origin` count from 0.

**Tick**:
One fixed-length step of live mode's simulation. A run is defined by its ticks,
so tick N is the same on any machine, however fast it draws.
_Avoid_: frame (that's one redraw of the screen, which may run several ticks or none)

**Run**:
A live world's ticks, counted from tick 0, the world `build` made. Restarting
or changing anything `build` reads starts a new run, except the rules while
rewiring is on: the run takes those up at its next tick. The same config gives
the same run.

**Forming**:
A connector rewiring has just made, fading in over `fadeIn` seconds. Its pair
isn't scored again until it's alive.

**Alive**:
A connector at full strength, the only kind rewiring can break. One without a
`Life` component, as every connector `build` makes is, counts as alive.

**Breaking**:
A connector rewiring has broken, fading out over `fadeOut` seconds, then
despawned. Its pair can't form again until it's gone, so it never flickers.
_Avoid_: dying, removed (it's still there, and still pulls, until the fade ends)

**Look component**:
A component that says how an entity is drawn: its shape, fill, stroke or
caption. Only styles write these.
_Avoid_: style component

**Caption**:
The text a box node shows, with its colour swatch. A style derives it from the
node's `Label` and `Colour`, or generates one (`N12`) when there's no `Label`.
It's a look, so the node's data never changes.
_Avoid_: label (that's the data the caption is made from)

**Source image**:
The picture the image generators read, decoded to pixels in memory and never
saved. It's fitted inside the bounds whole (`contain`), and nodes are placed
in that rectangle. One per sketch, passed to every generator on `ctx.image`.
_Avoid_: input (that's how it's loaded)

**Elbow**:
A connector drawn as three straight runs at right angles, turning at the
midpoint. It runs first along whichever axis its ends are further apart on.

## Decisions

**A generator slot that's off stays in the list.** This is the slot rule
above, and for generators it matters most. `build()` forks each generator
slot's stream, and tags its nodes' `Origin`, from the slot's index in
`config.generators`. If slots that are off were filtered out first, turning
slot 2 off would make slot 3 the second slot: it would draw from slot 2's
stream and every one of its nodes would move. `pipeline.test.ts` checks that
turning slot 2 on, or changing its params, moves neither slot 1's nodes nor
slot 3's.
