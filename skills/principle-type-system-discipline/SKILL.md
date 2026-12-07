---
name: principle-type-system-discipline
description: "When designing static types or function signatures, make illegal states unrepresentable, parse boundary data, and exhaust variants."
disable-model-invocation: true
---

# Type System Discipline

Make the compiler reject impossible states, mismatched primitives, and unhandled variants.

- **Brand semantic primitives.** If two arguments share a primitive type but mean different things, give each its own type, such as a user ID versus an order ID or seconds versus milliseconds. Validate once when creating the branded value.
- **Parse external values into domain types.** Treat JSON, RPC payloads, CLI arguments, config, environment variables, and database rows as untyped until a boundary parser returns the domain model. Follow [Validate system boundaries](../principle-validate-system-boundaries/SKILL.md) for where to establish that guarantee. A bare cast or suppression is not proof.
- **Handle variants exhaustively.** Model distinct cases explicitly and use the language's exhaustiveness check so a new case cannot be silently ignored.
- **Derive types from authoritative schemas.** When a schema file owns a shape, derive the type from it instead of hand-rolling a parallel one.

**Check:** For two arguments with the same underlying primitive but different meanings, confirm that swapping them is rejected by the compiler and that both correctly parsed values can still be passed.

For TypeScript syntax and stricter local rules, see the [TypeScript language guide](../programming/references/typescript/README.md).

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
