---
name: maintain-verification-skill
description: "Audit a project verification skill and feature map against source and a live pass, keeping only proved guide or harness corrections."
disable-model-invocation: true
---

# Maintain a verification skill

Use this for an existing project verifier with Launch, Drive, and a feature map. Resolve ambiguity about which guide before acting. If none exists, stop and point to [Create a verification skill](../create-verification-skill/SKILL.md). The unit of coverage is the feature, not every sentence in the guide.

Only correct the authorized verifier's own guide, feature map and harness. Don't change product code, install dependencies or managed skills, or cause unapproved target side effects. Keep temporary run notes in scratch, out of the change.

## 1. Audit the feature map and source

1. Match the index to its feature files and correct missing, extra, duplicate or dead entries; don't add a generated inventory.
2. Read the source for every feature file. Use one read-only worker per file in parallel when native delegation and capacity allow; otherwise collect the same per-file receipts sequentially. Readers neither edit nor drive. Each returns the user-facing behavior, source entry points, likely drift with citations (or none), and one concise live recipe.
3. Reconcile every receipt before driving. Spot-check cited drift and merge overlapping recipes into as few app states as practical without losing coverage. Look through recent changes for missing user-facing features; require a concrete source path before adding one.

## 2. Drive, diagnose and re-prove

The coordinator exercises every feature live at least once, even if source looks unchanged. Follow the existing Launch model: serial drives in one owned running instance for a UI or server, or fresh isolated sessions for a short-lived CLI. Record the exercised entry points; don't count unexercised paths as covered.

- Run Doctor before the first drive, on each fresh instance or verification session, and after a failed or surprising drive. If Doctor cannot detect a bad app state, reset to a known state or relaunch an owned instance before continuing. If Doctor itself is demonstrably wrong, correct the guide and retry once, restarting only what the correction invalidated.
- For an unreachable feature, record the attempted route and the concrete missing prerequisite. That's an explained coverage gap, not live coverage; an omitted prerequisite in the guide is drift.
- Keep captured evidence at the guide's named location and confirm it survives each cleanup. Clean what a failed drive started even if the process is stuck, has exited, or the instance is shared; remove only owned residue, never someone else's instance.

Classify each discrepancy before editing:

- **Guide drift:** the intended behavior works but an instruction, prerequisite or expected result is stale. Correct it from observed behavior and the supporting contract.
- **Harness gap:** the feature works through the supported user path but the harness cannot drive or observe it. Fix the owned harness; shipped helpers must be executable and their invocation documented in the skill.
- **Product defect:** the actual user path violates the intended contract. Report the failing path, expected and observed behavior, and retained evidence. Don't rewrite the guide to treat failure as success.

Re-drive corrected steps live. Do the final teardown after the last re-proof and confirm that evidence remains accessible at its named location.

## 3. Report or stop

- **Clean:** every in-scope feature received source and live coverage and nothing needs correction. Leave the tree unchanged; no branch or PR.
- **Changed:** authorized corrections were made and proved. Re-read each changed file, then report the paths and proof. If publishing is separately authorized, keep the proven corrections together in at most one PR.
- **Blocked:** required coverage, proof or a safe authorized edit could not be completed. Report the exact blocker, exercised features and entry points, unreachable journeys, and confirmed drift or product defects. Don't claim the rest passed or open a PR for an incomplete pass.

Source: [pinned pstack procedure](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/maintain-verification-skill/SKILL.md). [Attribution and license](../superstack/ATTRIBUTION.md).
