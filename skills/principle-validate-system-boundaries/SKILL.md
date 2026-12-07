---
name: principle-validate-system-boundaries
description: "When wiring validation or adapters, parse external input at the boundary and keep business logic independent of transport and framework types."
disable-model-invocation: true
---

# Validate system boundaries

Validate, narrow types, and handle errors where data crosses a system boundary (CLI args, config files, external APIs, network). Inside, trust the types: don't revalidate established guarantees or check for null where the type already excludes it. Parse raw data into domain types at the boundary, and keep transport and framework types out of the public domain surface. Keep business logic in pure functions with no framework dependencies and let a thin shell perform the effects.

1. Is the data crossing a system boundary now? If not, drop validation that just repeats a guarantee made at the boundary. For example, parse raw CLI arguments into domain values once, then pass those values to the logic instead of rechecking raw argument shapes. Keep required authorization and business-invariant checks at their owners.
2. Can this be a pure function the shell just calls? If so, extract it from the adapter and let the shell perform the effects.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
