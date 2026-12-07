---
name: typescript-best-practices
description: "Review TypeScript models, narrowing, boundaries, call contracts, and tests without relaxing the programming rules."
disable-model-invocation: true
---

# TypeScript best practices

Read [type-system discipline](skill://principle-type-system-discipline) first and the [TypeScript programming rules](skill://programming/references/typescript/README.md) before editing. The latter own the language rules, tooling, and compiler gate, including exhaustive switches via `assertNever`.

1. **Models and inputs:** Use the [TypeScript modeling examples](skill://programming/references/typescript/data-modeling.md) and [boundary discipline](skill://principle-validate-system-boundaries). Keep the simplest total type that constructs only valid values: a list of pairs rather than a flat list that might end mid-pair, or a start and a validated duration rather than an independently set end.

   Parse external `unknown` into a named domain type. Prefer the existing runtime schema to handwriting a shape guard. Brands come from schema parsing or a verifying predicate, never an unchecked `as`. Derive types from the owning schema or signature (`Pick`, `Omit`, `Parameters`, `ReturnType`, `Awaited`, `typeof`) instead of restating its contract.
2. **Narrowing and calls:** Prefer a discriminant, then `in`, `typeof`, or `instanceof` as appropriate, then a verifying `isX` or `hasX` predicate that checks every claim it makes. Avoid casts; any assertion the project permits still needs prior validation. Use `satisfies` when a literal should retain its inferred type. Prefer typed object arguments for multi-argument calls, especially when callers could swap same-typed values. Keep simple or hot-path calls positional when appropriate; don't add an untyped options bag or a wrapper for ceremony.
3. **Proof and telemetry:** Use the [test authoring gate](skill://programming/references/testing/README.md): prefer the framework's real test primitives and check owned disposables or fixture isolation where relevant. Exercise the running UI if it owns the behavior. A parser test should see the boundary reject an invalid ID, not just show that a cast compiles. Use the [logging contract](skill://programming/references/logging.md) for structured diagnostics with a correlation ID; no debug prints in shipped code.
