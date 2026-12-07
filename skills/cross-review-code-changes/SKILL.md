---
name: cross-review-code-changes
description: "Challenge a change or design with independent adversarial probes and report only findings reproduced against the intended behavior."
disable-model-invocation: true
---

# Cross-review code changes and designs

Break the claim, not the working tree. This is a scoped review, not permission to apply fixes or run the full review gate. Read the [counterexample standard](../review-work/references/change-risk.md#counterexamples-challenge-the-claim).

1. **Frame:** use the named target. Otherwise scope the diff from its merge base with the repository's base branch through the working tree. Read the request and relevant commits or PR description. [Restate the user's intent](skill://restate-user-intent) and say what would disprove it. Ask about ambiguity that would change the verdict before grading findings.
2. **Fan out:** use the [native dispatch procedure](../run-parallel-work-batch/references/native-dispatch.md#2-fan-out) for one independent batch when permitted. Aim for three reviewers, with at least two for a panel; use live compatible roles and model selection, and use model diversity where permitted. Do not substitute for a required reviewer. If fewer than two can review independently, or probes are unavailable, report the reduced coverage rather than simulating a panel. Give each reviewer the same intent, scope, exact baseline including scoped uncommitted changes, and probe permissions. Use separate isolated checkouts when reviewers need writable copies of that baseline; keep repros out of the product tree.

   Give every reviewer the same challenge: break the claim on the real code and report a title, exact command or steps, actual output, and expected output derived from the intent. For a design or plan, run a representative prototype or probe the current tree and label what it establishes. Leave out issues not proved by a run. No findings is a valid result.

3. **Verify:** rerun each candidate reproduction against the stated baseline and confirm it actually breaks the intent. Keep all verified findings, merging duplicate root causes; don't pick a winning reviewer. Drop style judgments, speculative future failures, commands that don't reproduce, and setup failures unrelated to the claim. A valid review can end with no surviving findings; this does not prove overall safety.

Return **Intent**, **Findings** (title, entry point and baseline, exact repro, expected and observed behavior, why it violates intent, and which reviewers found it), and **Dropped** (per-reviewer counts and reasons). Say **no verified findings** when none survive. Name unavailable reviewers and any untested or blocked paths. Leave the code unchanged.
