---
name: principle-minimize-reader-load
description: "When code is hard to trace, reduce indirection between the question and answer and shrink the amount of hidden or mutable state."
disable-model-invocation: true
---

# Minimize Reader Load

Reader load is the work a reader must do to understand code. It has two independent axes: layers to trace between the question and the answer, and hidden or mutable state to hold in their head. Guard both.

- Inline layers that only forward: wrappers with one caller, adapters with no second implementation, pass-through methods. Keep a layer that owns a real contract, effect, or boundary.
- Shrink state scope: returns over mutations, locals over fields, fields over module state, module state over globals. Derive instead of sync.
- Name an invariant once at the boundary, not in every consumer.

The test: can a new reader answer “where does X come from?” and “what can change X?” in under 30 seconds? If not, cut layers or cut state without breaking a supported contract.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
