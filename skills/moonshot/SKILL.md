---
name: moonshot
description: "Moonshot Engineering for explicitly requested 10x–100x performance gains, radical codebase reduction without behavior loss, bug history to property tests, or implicit-invariant proof and counterexample audits. Not for routine fixes, features, refactors, or reviews."
disable-model-invocation: true
---

# Moonshot Engineering

Use an ambitious engineering target to question architecture, remove work that earns no place, generalize regressions, or expose hidden assumptions. Ground the work in baselines, reproducible tests, and actual contracts.

## Activation and boundaries

- **Explicit intent only.** Use `/skill:moonshot` or a request that clearly names one of the four engineering modes below. Do not route routine bug fixes, small features, ordinary refactors or reviews here. Combine modes only when the user explicitly requests it.
- **Plan before sweeping edits.** For destructive cuts or architectural rewrites, present the measured baseline, bottlenecks or removal candidates, and staged verification plan before editing. A request to execute immediately does not require a second approval for the same scope. Ask if a consequential plan choice or destructive action is not already authorized. An audit or plan-only request stops at the evidence and recommendation.
- **Keep the requested bar honest.** If physics, network round trips, required behavior, or an external contract rules out the literal target, show the quantitative bound and propose the strongest achievable structural improvement. Distinguish a measured result from an estimate; do not redefine the target as achieved.
- This skill does not enable Superstack, create or resume a native goal, start unattended work, or grant tools, installs, spending, commits, or publication.

## Select the mode

### Mode 1: Order-of-magnitude performance (`10x–100x faster`)

1. **Measure first.** Establish a reproducible baseline on the real workload: applicable latency percentiles, throughput, and CPU, memory, or I/O profile. Read the [shared benchmark checklist](../debugging/references/methodology/benchmark-checklist.md) from this skill's directory for comparable samples and equivalent completed work. It does not require activating Superstack.
2. **Look beyond micro-tweaks.** Trace the whole path. Consider complexity, representation and memory layout, redundant I/O, serialization, lock contention, batching, vectorization, caching and precomputation, or eliminating work altogether.
3. **Rank two to four structural options.** For each, state the estimated order of gain, complexity, and behavioral risk. Tie the estimate to the observed limiter and check what could make it wrong.
4. **Execute and verify in slices.** Rerun the exact benchmark and correctness checks after the applicable changes. Report before and after on the same workload; a faster run that did less or different work is not a win.

### Mode 2: Radical codebase reduction (`delete half without breaking behavior`)

1. **Lock down behavior.** Identify or add baseline checks for supported APIs and critical user flows before deleting anything.
2. **Find structural excess.** Check dead code and flags, unreachable paths, orphan helpers, single-implementation abstractions, pass-through wrappers, duplicate pipelines, parallel legacy routes, and custom code that existing primitives can replace. Verify real callers before classifying a path as unused.
3. **Stage cuts by risk.** Start with proven dead code, then redundant wrappers, then architectural consolidation. For each group, estimate the lines or files removed and identify the checks that preserve behavior.
4. **Remove one cohesive slice at a time.** Run its affected checks before advancing. Report the actual line and file deltas and results, not the cut-list estimate.

### Mode 3: Bug history to property tests

1. **Mine real fixes.** Read relevant commits, issue or PR references, and existing regression tests within the requested scope or time range.
2. **Group by root cause.** Turn incidents into failure classes such as round-trip serialization, idempotency, ordering, invalid state transitions, empty or Unicode inputs, or concurrency.
3. **Encode executable properties.** Use the repo's existing property-testing ecosystem or a deterministic seeded generator when no library is available. Test behavior across the class, not only the original literal.
4. **Run the affected tests.** Map each property to the historical fixes it generalizes. Report reproducible or minimized counterexamples and keep newly found product failures separate from verification failures.

### Mode 4: Implicit invariant audit

1. **Extract the assumptions.** Inspect types, state transitions, failure and retry paths, concurrency, caching, persistence, and module boundaries. State what must hold and for which callers or states.
2. **Classify every scoped invariant.** Use **Proved** only with a concrete type, exhaustive, algebraic, state-machine, or formal argument and exact code references. Use **Falsified** with a reproducible input, call sequence, or failing test. Use **Unverified** when an external guarantee or missing observation prevents either verdict; name the evidence that would settle it.
3. **Recommend hardening.** Turn fragile assumptions into explicit types, boundary checks, or properties. Implement hardening only when requested; a counterexample is not permission to fix the product.

## Delegate a bounded slice

When a materially independent investigation can help, use the native [`moonshot-task` agent](../../agents/moonshot-task.md) if available and permitted. Give it the selected mode, exact path or historical range, target, observed baseline, preserved behavior, allowed tools and writes, and the evidence to return. Leave its method open. Use owned or disjoint write scopes for experiments and omit model overrides to use the operator's SLOW role. The lead owns integration and final verification; a worker's result alone is not proof.

## Output contract

Report **Target and baseline**, **Structural options or findings**, **Outcome and proof**, and **Remaining ceiling and risks**. Use the measure that matches the mode: benchmark delta and correctness, lines and files removed with preserved behavior, tested properties linked to bug classes, or a proved/falsified/unverified invariant table with reproducible evidence.

Source: [attribution](../superstack/ATTRIBUTION.md#moonshot).
