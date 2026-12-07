---
name: principle-redesign-from-first-principles
description: "When a new requirement challenges an existing design, treat it as foundational, then deliver the coherent change in bounded increments."
disable-model-invocation: true
---

# Redesign From First Principles

When integrating a change, don't bolt it onto the existing design. Redesign as if the requirement had been a foundational assumption from the start.

1. Read the affected files, callers, and contracts to understand the current design.
2. Ask: “If we were writing this from scratch with this new requirement, what would we build?” Compare that answer to the existing design and keep what already fits.
3. Propagate the change through every affected reference: types, docs, examples, rationale sections.
4. Think about the whole redesign, then deliver it incrementally within the authorized scope. Preserve supported contracts unless the change explicitly replaces them.

**Check:** Walk the new requirement through a real caller and its documented example. If either still assumes the old model, the redesign has not reached every affected reference. This method preserves option value; it doesn't require a rewrite when a smaller coherent change suffices.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
