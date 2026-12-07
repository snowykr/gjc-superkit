---
name: principle-make-operations-idempotent
description: "Before adding retry, replay, or resume to a state-changing operation, determine what already took effect and verify convergence at the real consumer."
disable-model-invocation: true
---

# Make Operations Idempotent

Apply this before choosing the semantics or adding the retry or the effect it will repeat. Skip pure calculations and unrelated effects left unchanged.

1. Trace one logical request from its entry point to every in-scope effect. Establish the identity that survives attempts and distinguishes separate requests, even when their inputs match. Locate each commit and acknowledgement boundary. A timeout or missing acknowledgement does not mean the effect failed.
2. Resume from authoritative state, not from what the last attempt intended to do. Use the operation's existing identity, an idempotent primitive, or a durable receipt the effect owner can enforce. Apply only missing effects; check that each reachable partial state can be recognized and reconciled. A receipt written separately from the effect can still leave a gap after a crash. If the outcome cannot be distinguished from a failure, do not add blind automatic replay for that case.
3. Walk every point at which a crash could leave a different state. For each leftover lock, temporary file, incomplete record, or job claim, identify evidence that distinguishes abandoned state from live work and reconcile what remains. Publish file replacements by writing a temporary file on the same filesystem and atomically renaming it into place where supported.
4. Submit the same logical request twice and count the effects at the real consumer, not the successful returns. Where feasible, interrupt at the distinct crash boundaries, including after a partial commit and after a commit whose acknowledgement is lost, then retry with the same identity. Confirm that committed effects are not repeated and missing effects complete. Submit two independent requests with matching inputs and distinct identities to check that both take effect. Exercise these cases only in an authorized environment that contains their effects.

Stop when the affected operation converges to its intended state without duplicating committed effects or merging independent requests. If fault injection or inspection of the real consumer is unavailable, identify the unverified boundary; do not treat a double success or a mock call count as proof.

**Use:** Before adding a retry to job submission, check whether the queue accepted the job when the caller timed out. Reuse the request identity at the queue: the replay leaves one accepted job, while a second independent request with the same payload yields a second job.

**Skip:** A retry around a pure calculation does not need an idempotency layer. Leave an unrelated enqueue path unchanged.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
