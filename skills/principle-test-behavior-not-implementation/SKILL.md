---
name: principle-test-behavior-not-implementation
description: "When writing or judging a test, assert what callers observe so broken behavior fails it and internal refactors do not."
disable-model-invocation: true
---

# Test Behavior, Not Implementation

A test is a claim about what users of the code can observe through its interface: return values, errors, state they can read back, and effects on outside systems. Private helpers, internal call order, and intermediate data are implementation.

Judge each test against two imagined edits:

- **Break the behavior** (a wrong value, a skipped or doubled effect). If the test still passes, it proves nothing. The usual causes are a loose assertion, an expected value computed by the code under test, and an assertion on data the test built itself.
- **Change the internals** and keep every observable result. If the test fails, it is pinned to the implementation.

Keep a test that catches the first edit and survives the second. Rewrite or remove other tests only within scope, without dropping coverage of a supported contract. Drive the code through its public interface with a concrete input, and derive the expected value from the requirement. For example, what an external service receives is behavior; a call to an internal helper is not. Pair “this never happens” with a case where it does happen. Assert the error type that callers branch on, not incidental wording; assert the message if that exact text is itself the contract.

See the [Programming testing contract](../programming/references/testing/README.md) before editing tests.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
