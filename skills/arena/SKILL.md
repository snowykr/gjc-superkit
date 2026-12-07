---
name: arena
description: "Run and cross-judge independent candidates, then synthesize and verify one artifact. Use for explicit Arena or synthesis requests, large or contested designs, and broad change-impact reviews."
disable-model-invocation: true
---

# Arena

Use for `/skill:arena`, an explicit “arena this,” a request to synthesize independent candidates, or when [architecture](../design-code-architecture/SKILL.md) or [change-impact review](../assess-change-impact/SKILL.md) requires independent alternatives. A ranking-only request or a question about Arena does not activate it by itself. Read and apply the procedure directly when routed; do not simulate a slash command or switch modes.

The caller defines the artifact and scope: competing designs for a design decision, independent reports about the same change for impact review, or isolated implementations only when implementation is authorized. For a review, cross-judge the complete reports and merge substantiated findings and useful checks into one report, not patches into the product. For a design-only request, validate the combined design against its traced callers and failure case; do not implement it. The workflow does not grant tool access, paid model use, or permission to share data or apply an artifact.

Before launching anything, track Frame, Fan out, Cross-judge, Pick, Graft, and Verify in the current native tracker if available.

## Phase A: Frame

1. State the artifact each candidate must produce. Follow [the shared comparison setup](../superstack/references/compare.md#prototype-bakeoff) for comparable inputs, permissions, and isolation.
2. Freeze **three to six concrete, gradeable criteria** and the handling of missing candidates and ties before dispatch or before grading supplied artifacts. Candidates get the same task and grounding, not the picker’s rubric.
3. Plan three runners when permitted. Use configured native OMP roles and exact available model IDs only when the live schema and authorization support them. Prefer different families for judgment-sensitive work; repeating a model is fine when the work is generation-bound. Add seats only for distinct design directions. Do not change settings or guess slugs. Use at least two comparable independent candidates, and record unavailable seats.
4. Give each runner a separate owned output location. For independent repo edits use the host-approved isolated checkout mechanism; keep artifacts out of the product tree until separately authorized.

## Phase B: Fan out

Use the [native dispatch procedure](../run-parallel-work-batch/references/native-dispatch.md#2-fan-out) for new candidates: when the live host advertises the batch, dispatch one native `task` call with every independently ready candidate in `tasks[]`; otherwise follow only the host's advertised single-item contract. Give each the common brief, the exact paths and revision or identity of the same approved grounding, and its own output path. Ask for the artifact and a short rationale including rejected alternatives. If the user supplied independent artifacts and asked to synthesize those, collect them instead of launching new candidates. Wait for terminal results. Record dropouts or invalid artifacts; proceed only when at least two comparable candidates remain and the predeclared rule allows it. Do not simulate a missing candidate or call serial work a parallel run.

## Phase C: Cross-judge

Only after candidates finish, select one fresh, read-only native judge or task role whose authorized model is verified to be from a different vendor than the parent. Send the complete usable artifacts and frozen rubric, not the parent's provisional pick. Ask for criterion-by-criterion scores keyed to artifact path or label, a proposed base, and any graftable strengths. The parent can start reading while the judge scores, but must account for its terminal result before picking. If no eligible judge is available or the vendor cannot be verified, mark Phase C skipped with the reason. Do not present a same-vendor, unknown-vendor or self-review as a cross-judge verdict.

## Phase D: Pick a base

Read every usable candidate end to end. Score each criterion and compare with the cross-judge if it ran. On disagreement, revisit both rationales and the rubric before deciding, not a vote. Pick the base a maintainer can extend without breaking invariants; for a close tie use [the cleaner boundary or smaller API](../principle-prefer-smallest-complete-change/SKILL.md). If no base is defensible, report an inconclusive comparison.

## Phase E: Graft

Walk each losing candidate again. Take only the supported improvements that fit the base, usually one or two per candidate; [integrate them into the design](../principle-redesign-from-first-principles/SKILL.md) rather than pasting them mechanically. If candidates converge on one shape, record the consensus and keep it without grafts. If they diverge so much that the brief cannot distinguish them, identify what Phase A missed and reframe rather than averaging them; launch a new batch only within the authorized scope.

## Phase F: Verify

Use [Verify at the real consumer](../principle-verify-at-real-consumer/SKILL.md) on the actual synthesis, including interactions introduced by grafts. Passing candidate checks does not prove the final artifact. If a graft is wrong or a candidate already addressed a problem the synthesis missed, return to Phase E with the existing artifacts and verify the corrected synthesis. If the problem is in Phase A's brief or rubric, reframe it and rerun candidates in fresh isolated outputs only when a new batch is authorized. If neither repair is available, report the synthesis as unverified and name the gap. Do not paper over a failed check.

## Outputs

One synthesized artifact and a short note naming the base and why, the cross-judge verdict or reason it was skipped, grafts and source candidates, rejections, convergence or dropouts, and the final verification result.

Source: [pstack Arena at `c3fd8951`](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/arena/SKILL.md). [Attribution and license](../superstack/ATTRIBUTION.md#standalone-pstack-catalog).
