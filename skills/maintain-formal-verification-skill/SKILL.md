---
name: maintain-formal-verification-skill
description: "Reconcile formal checks with changed code, rerun their controls, and distinguish model drift from product defects."
disable-model-invocation: true
---

# Maintain a formal verification skill

A passing check on a stale model is not evidence about the current code. Use this pass for merges, refactors, or changes that bypassed an existing project-local formal verification method. Edit only authorized models, properties, harnesses, and verification skill files; product fixes are separate.

## 1. Inventory and run the existing checks

Find methods by what they do rather than by filename: a project-local model, proof or code-level verifier tied to named code. Review the requested method or all in-scope checks. If none exists, stop and point to [Create a formal verification skill](../create-formal-verification-skill/SKILL.md).

Record each property, covered files and functions, tool and command, bounds, assumptions, and last confirmed correspondence revision. If the revision is absent, cite the last verification edit as an unconfirmed starting point and reconstruct the mapping. Before editing verification files, run the existing checks on their documented inputs and record their outcomes. Neither a pass on the old description nor its failure decides what the current code does.

## 2. Reconcile covered code and promises

For each check read the relevant commits, messages and diff from its sync revision through the current tree, including local edits. Trace moved or split functions, new paths and writers of guarded state, changed value ranges and changed atomic or failure boundaries. Classify changes against the model or harness, not just commit messages:

- **No effect:** the covered behavior and correspondence are unchanged.
- **Verification drift:** implementation steps, guards or domains changed; the model or harness no longer matches the code.
- **Intended promise change:** the supported contract changed, with evidence in docs, tests, changelog or the relevant change. Change the property only within authorized scope; cite the evidence and record the old and new wording.
- **Possible breach:** implementation changed without evidence that its promise changed. Keep the property and investigate a violation as a bug candidate.

Update the verification from implementation evidence before rerunning, using [code correspondence](../superstack/references/formal-check.md#establish-correspondence). Keep bounds unless the change makes them wrong and disclose any changed bounds, assumptions or exclusions. Never reshape the model or weaken the property just to pass.

## 3. Rerun, check correspondence and re-prove sensitivity

Run the reconciled check on unchanged product inputs. Replay each counterexample against the real implementation step by step: an impossible step identifies model or harness drift to fix and rerun; a feasible trace that violates the promise is a product bug. Unknown feasibility is unresolved, not a bug confirmation or a pass. For a real bug, find the introducing revision when evidence permits and include a cheap real-code reproduction if available and authorized. If the old check passed on a stale description, say so.

For each reconciled check, use an authorized isolated scratch change to break the **real code** in the way the property guards against. Apply the [negative-control technique](../superstack/references/formal-check.md#calibrate-with-a-negative-control), preserving separate evidence for changed code, any hand-written model changes and the observed violation. A deliberately broken model alone is not a product mutation. Drop the break and remove owned scratch state, then confirm the unchanged run returns to the same pass or findings, with evidence retained outside scratch. A pass without a proved relevant control is incomplete.

Refresh coverage, command, bounds and assumptions from the rechecked artifacts. Follow the revised guide as the next agent would. Advance the sync record only to the revision or exact inputs whose correspondence and rerun are established; leave the confirmed record unchanged for a blocked check and say so. Don't claim HEAD covers dirty inputs.

## 4. Report per check

- **In sync:** the mapping still describes the current code and the check passed.
- **Updated:** the mapping or intended contract was reconciled and the check passed.
- **Bug:** the current mapping yields a feasible violation. Note any verification update needed to expose it.
- **Blocked:** correspondence, execution or a required control could not be established; give the exact reason and separately identify any confirmed finding.

Include reviewed revisions, changes and reasons, baseline and current results, negative-control evidence, and uncovered behavior. Give each real bug as a numbered trace and a sentence about user harm, with the introducing revision if established. Distinguish verifier drift and stale passes from product defects. Keep verification changes separate from any later product fix; this procedure authorizes no dependency installs, publication or unapproved target side effects.

Source: [pinned pstack procedure](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/maintain-formal-verification-skill/SKILL.md). [Attribution and license](../superstack/ATTRIBUTION.md).
