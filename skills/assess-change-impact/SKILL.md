---
name: assess-change-impact
description: "Trace what a change could break beyond its diff and test the key compatibility or runtime premise on the real consumer."
disable-model-invocation: true
---

# Assess change impact

Use this for “What else could this change break?” Apply the [targeted change-risk method](../review-work/references/change-risk.md) to the named diff or design, not as a general review.

Read the full scoped diff, including removed symbols and behavior not apparent from the patch. For a PR, inspect the actual base, head and relevant commits through the available read-only Git or PR route; don't infer them from the description or change the user's checkout. Follow the highest-risk path beyond symbol references: inspect the shipped dependency source and any local patch, and check lifecycle order (microtasks, unmount or teardown) as well as data consumers across versions or languages when they can reach that path.

Prioritize the one or two safety premises by likelihood and consequence, not by how unfamiliar the code looks. Seek the strongest affordable evidence: unsupported assertion → source with `file:line` and pinned version → traced reason the bad path cannot occur under stated assumptions → real-code test or reproduction → reproduction in the running app.

For a large or wide change, run [Arena](skill://arena) with independent reviewers answering the same question on the same pinned input. Ask them for evidence on the safety premise and counterexamples; cross-judge the reports, then merge the supported findings, not the votes. Use read-only or isolated probes allowed by the original review. If the required panel or cross-judge cannot run, report the gap and return useful unilateral evidence without calling the review independently confirmed.

Return **What changed**, **Safety premise and proof level** (input, version, invocation, expected versus observed result, or **unproven**), **Confirmed risks** (mechanism, `file:line`, likelihood, impact), **Cleared cases** (scope and evidence), and **Before merge** (the cheapest remaining useful check and how to run any reproduction). List plausible but unverified risks separately. When choosing or implementing a compatibility change, use the [shared decision-and-evidence format](../review-work/references/change-risk.md#compatibility-and-blast-radius-test-the-safety-premise).
