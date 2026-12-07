---
name: solve-open-ended-tasks
description: "Design and run an auditable playbook when no narrower workflow fits, with a baseline, hypothesis loop, and decision trail."
disable-model-invocation: true
---

# Solve open-ended tasks

Use for a substantial migration or multi-part change with genuine uncertainty about how to execute it. Use the narrower workflow when it already answers that uncertainty. Before changing product code, leave a reviewable playbook.

## Start

In the current task tracker, if available, put the applicable principle reads first, then track Frame, Design, Run, Log, and Verify. Start with [verification at the real consumer](skill://principle-verify-at-real-consumer) and [sequencing verifiable units](skill://principle-sequence-verifiable-units); read the design or ownership procedures below when their decisions arise. Do not start a new execution mode.

## Frame

Ground the work in the real input, observable behavior, and affected consumers. State a falsifiable done condition, the approximate number of affected units, the work each needs, and the blockers. Err toward more rigorous gates and retained evidence when reversibility or blast radius is uncertain: a reversible internal change may need one comparison, while a change to an external contract needs explicit evidence and rollback criteria. Show the framing and material tradeoffs before committing to a long run. Set a checkpoint and a stop condition for long or unattended work. Continue independent authorized work while a material decision is pending; neither a checkpoint nor silence authorizes additional spend, deployment, or irreversible changes.

## Design the playbook

Break the work into independently verifiable, landable units, testing the riskiest unknown first. Put common prerequisites and verification ahead of feature work. Set up the check and capture a pre-change baseline before implementing a feature; use the same observation for old and new behavior. For a consequential, hard-to-reverse choice, use [Design code architecture](skill://design-code-architecture) with its required Arena step before treating the choice as settled. If that step cannot run, name the unresolved decision and continue only independent authorized work. Skip the design pass for a settled mechanical step. Parallelize only across independent seams, with separate owned outputs or approved isolated checkouts for writers. Use [separate before serializing shared state](skill://principle-separate-before-serializing-shared-state) if ownership is contested. Preserve user-ordered items and real dependencies.

Write down each phase's input, hypothesis, bounded action, evidence gate, and rollback or next step for the reader to review. If the user asked only for a plan, stop here. Otherwise add the concrete units under Run in the tracker and log each decision as it happens, not in a reconstruction at the end.

## Run and record each experiment

1. State what would confirm or refute the hypothesis. Make the smallest authorized change that could distinguish those outcomes.
2. Observe the real artifact against the fixed baseline and gate. Inspect the output, not the worker's claim. Pair delegated work with an authorized independent reviewer when available; otherwise the lead inspects the evidence and reports that independence was unavailable. If a result passes too easily, check that the measurement really exercises the predicate. If the worker optimized around the gate, discard the result and clarify the contract before another attempt. Fix a flawed gate in its own change; do not weaken the pass condition to save a result.
3. Mark the unit **VERIFIED**, **NOT VERIFIED**, or **INCONCLUSIVE**. Keep an advance only when it meets the unit's bar and preserves required behavior. Discard a failed experiment's own separable changes without overwriting unrelated work. Verify each unit before starting its dependents; a failed or inconclusive gate does not unblock them.

## Keep the audit trail

Log evidence, pivots, failed attempts, and verdicts as they happen through [Log work decisions](skill://log-work-decisions). Use its single trail, or the owning workflow's existing trail instead of creating a second one. Keep it local by default; for work a reviewer cannot assess from the diff alone, include it only when authorized.

## Hand back

Check the integrated result on the real product against the original done condition; unit checks are not integration proof. Apply [Enforce recurring rules](skill://principle-enforce-recurring-rules) to recurring failures within scope, or name the missing enforcement. Return the playbook, rigor and why, decision-trail location, verified outcome, and open or inconclusive work.
