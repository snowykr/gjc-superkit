---
name: principle-design-core-structure-first
description: "Before writing logic, choose core types and structures for the dominant access patterns, settle state ownership, and sequence shared prerequisites first."
disable-model-invocation: true
---

# Design the core structure first

Get the data shape right before writing logic. Define core types early, trace every access pattern, and choose structures that match the dominant paths. DRY the structure, not every line.

Before sharing state between actors, ask what happens if another actor modifies it concurrently. If independent facts can overwrite each other, isolate them; if they must uphold one shared invariant, identify its owner. See [Separate Before Serializing Shared State](../principle-separate-before-serializing-shared-state/SKILL.md) for that decision.

Scaffold first. Whatever helps every later phase (CI, tests, shared types) goes first, after removing dead code. Keep scaffolding within the task and keep implementation units and any authorized commits small and single-purpose. For example, if every phase depends on one domain type, settle its shape and see how each caller will read and update it before implementing the feature paths. Don't add speculative infrastructure for hypothetical uses.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
