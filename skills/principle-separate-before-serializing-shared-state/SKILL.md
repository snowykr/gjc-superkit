---
name: principle-separate-before-serializing-shared-state
description: "When concurrent writers may update the same physical target, separate independent facts and serialize only a genuinely shared invariant."
disable-model-invocation: true
---

# Separate Before Serializing Shared State

Apply this at the ownership decision, before choosing a mutex, queue, or other serialization. Skip when there is already one effective writer over the complete update or when writers already publish to different targets without a shared invariant.

1. Trace each writer and reader to the actual write unit at the storage boundary: a replaced file, updated record, key, branch, or object. Show which read, decision, and write can overlap. Different fields in a file that each writer rewrites are still one write target.
2. If writers publish independent facts, give those facts separately writable keys, files, branch checkouts, state directories, or objects and combine them where they are read. Preserve the reader's contract and check that publication or aggregation does not introduce a new shared rewrite. Prefer separation to a lock that only protects the current layout.
3. If the same update really must be shared, state the invariant and serialize only its contested transition. Use a single writer, enforced non-overlapping phases, or a structural mechanism such as a transaction, compare-and-swap, or a lock that covers all writers. Cover the read, decision, and write together; ordering instructions alone do not enforce concurrency.
4. Exercise the contested interleaving, controlling the order at the write boundary rather than relying on timing. Observe the final reader-visible state: both independent facts survive, or the common invariant holds and the losing update is handled as the caller contract requires.

Stop once the observed interleaving supports the ownership choice. If it cannot be exercised, show the exact schedule and the storage guarantee on which the choice depends, and say what remains unverified. Do not add coordination to unaffected writers.

**Use:** Two workers read the same `state.json`, then each replaces it with its own field updated; the second replacement drops the first fact. Publish separately keyed results and verify that the reader sees both after the same overlapping publication. If two workers can instead claim the same last slot, protect the one claim transition and show that at most one succeeds.

**Skip:** Two workers already publish to distinct files, and a read-only aggregator combines them without any joint write invariant. Do not add a mutex around their publications.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
