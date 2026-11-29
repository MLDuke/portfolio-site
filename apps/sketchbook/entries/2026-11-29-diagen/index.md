---
title: "Diagen"
# description: 1-2 sentences. Feeds the journal card and the page meta/OG
# tags, so write it for someone who hasn't opened the entry yet.
description: "A diagram generator where nodes and connectors are entities in a small ECS: generators place the nodes, rules decide which pairs connect, and styles draw the result as a network or a diagram."
date: "2026-11-29"
slug: "diagen"
type: code
publish: false
# media: one item per image/GIF. src is relative to this entry folder;
# alt is required once src is set. To fill it in, drop the [] below and
# uncomment the example under it:
media: []
#   - src: "scroll-snap.gif"
#     alt: "Scroll snap prototype moving between image panels"
sourcePath: "src/"  # path to the source file(s), relative to this entry folder
---

A diagram generator built on two primitives, nodes and connectors, held in a
small hand-rolled entity-component store. Both primitives are entities, so a
connector can carry its own data (strength, shape, age) the same way a node
does, and a new kind of either is just a new component.

Generators place nodes: random scatter, Poisson disk, a jittered grid, or the
pixels and palette of an image. Rules give every pair of nodes a chance of
connecting: flat chance, distance falloff, k-nearest, colour similarity. Styles
turn the same graph into a network of dots and lines, or a diagram of labelled
boxes and elbow connectors. It runs once from a seed, or live, with a force
layout moving the nodes and connections forming and breaking over time.

Work in progress: so far one generator (random scatter), one rule (random
chance) and one style (network) exist.
