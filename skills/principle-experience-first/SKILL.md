---
name: principle-experience-first
description: "For product, UX, and feature-scope tradeoffs, choose the experience of the people who use or maintain the work over implementation convenience."
disable-model-invocation: true
---

# Experience First

When implementation convenience conflicts with user delight, choose delight within the agreed scope and requirements.

- Every feature, control, and option must be justified.
- Ship less, ship better: a polished experience with three features beats a rough one with ten.
- Prototype before committing to a design: design decisions are cheaper in disposable HTML than in production code.
- Get the details right: transitions, alignment, spacing, feedback, error states.
- Tighten the core loop: every feature should serve the central workflow or get out of the way.

The user is whoever consumes the work. For a UI that is the end user. For a library or an internal API it is the colleague who imports it. The engineer who maintains the code next is a user too. Weigh their experience the same way, and explain impact from their perspective.

Walk one representative core task and its error state in the prototype or existing product. If a proposed control doesn't improve that task or serve another agreed need, leave it out rather than trading polish for scope.

Foundations should serve the experience. [Foundational thinking](../principle-design-core-structure-first/SKILL.md) governs the *sequence* of work. This principle governs the *target*.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
