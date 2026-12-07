---
name: teach-system-concepts
description: "Teach what a system is, how it works, and why it was built that way."
disable-model-invocation: true
---

# Teach system concepts

Choose the few things the reader should understand from what they already know and why they are asking. Do not quiz them or change the work. Someone about to change a subsystem needs ownership, invariants, and relevant edge cases; a newcomer needs to see the basic mechanism first. Skip what they plainly already know.

Read enough of the actual work to get oriented. For a subsystem, read and follow both [how code works](../explain-how-code-works/SKILL.md) and [design rationale](../explain-design-rationale/SKILL.md) as distinct investigations, in parallel when permitted. For a small question, one may suffice. Use their findings rather than repeating their research. Blend them into one account and keep the rationale's confidence language intact, even when you reword the rest.

1. Give the smallest complete answer first, in a sentence or two. Define the thing in plain words using its usual name, then say what problem it solves here. In a live exchange, stop there and let the reader decide whether to go deeper. In a one-shot answer, include the necessary layers and leave any concrete thread worth exploring next to the end.
2. Walk one real input or user action through it. Name the pieces when they become useful. Explain an important design choice in that flow and show a common mistake or edge case if it helps.
3. Use a concrete diff, trace, or small diagram when it explains faster than prose. Use arrows and labels for a flow. Use a sketch or actual capture for a spatial idea. For a diagram with three or more moving pieces, start with the first relationship. Redraw it with one piece or connection added at a time rather than putting everything in a single reference diagram.

Apply [Unslop](../unslop/SKILL.md) to each reply. Use plain spoken language and one name per concept. Prefer periods and split sentences that need more than two commas. Name the mechanism instead of using a metaphor. Skip framing headers like "key insight," scripted pauses, quizzes, mirrored contrasts, and generic closers. Return the explanation itself, not a report about teaching it.
