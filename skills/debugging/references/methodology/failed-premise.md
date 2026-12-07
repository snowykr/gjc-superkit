# Diagnose a failed premise

When two distinct changes or test changes assumed the same cause and failed the same behavior check, pause before the next attempt that depends on it. Repeating a command on an unchanged case, two reports of one attempt, or unrelated failures do not qualify. Include evidence from earlier turns or workers when it establishes both failures.

1. Identify the two attempts, the shared failing check, and what both assumed about the triggering input or state. State that premise as a claim that one observation could contradict.
2. Predict what would differ if it held or did not. Use the smallest authorized discriminating probe on the failing case, or reuse evidence that already distinguishes the predictions. A disputed runtime claim needs a runtime observation; a debugger or another patch is not required if a trace answers it.
3. If contradicted, discard fixes that depend on the premise. Trace the newly distinguished caller, input, or state to the owning decision before choosing another change. If supported, explain what the two attempts missed. If unresolved and no remaining authorized probe can settle it, stop that branch and report the missing observation and what it would distinguish.

Record the premise, contrasting predictions, observation and resulting decision in the existing findings or execution ledger. This does not lift an attempt bound, restart paused work, or authorize edits, access or retries that were not already allowed. See [attribution](../../../superstack/ATTRIBUTION.md#root-cause-and-fix-integrity).
