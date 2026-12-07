---
name: principle-migrate-callers-then-delete-legacy-apis
description: "When a coordinated internal API change needs no backward compatibility, migrate callers and delete the old API in the same wave."
disable-model-invocation: true
---

# Migrate Callers Then Delete Legacy APIs

Apply this to a simplification or refactor that changes an internal API when the project can absorb a coordinated break and no supported consumer requires the old contract. If a public consumer, older reader, or persisted format might still depend on it, use the [change-risk method](../review-work/references/change-risk.md) before choosing what can be removed. Keep and document compatibility when it is required or when removing it remains unproven.

1. **Find all consumers.** Inventory callers, exports, tests, docs, and examples using the old API. Check string-based uses and other references a symbol-aware rename can miss. Establish that no supported caller outside the cutover needs the old contract.
2. **Migrate, then delete in the same wave.** Update every caller to the new API, then remove the old API, aliases, and obsolete adapters in one coherent change. Do not leave a shim or parallel path for migrated internal callers.
3. **Preserve behavior proof.** Update tests to assert the new contract and keep tests of supported behavior that must not change. Delete obsolete implementation-only assertions only with the [test retention proof](../programming/references/testing/junk-classes.md#proof-rule-for-d-and-c). Check that no references still use the old API, and exercise the new API through a real caller; compilation alone does not prove the cutover.

In the reply or handoff, name `principle-migrate-callers-then-delete-legacy-apis`, the compatibility choice, and the caller evidence or what remains unverified.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md#standalone-pstack-catalog).
