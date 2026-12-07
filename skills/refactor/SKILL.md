---
name: refactor
description: "Refactor focused-to-medium changes without changing behavior: pin the contract, simplify the structure, migrate callers, and prove equivalence."
disable-model-invocation: true
---

# Refactoring

**You own the contract. The structure changes. The behavior does not.** A feature adds behavior; a bug fix corrects it.

If cleanup reveals a missing feature or a real bug, split it out and deliver the structural change first against the pinned contract. An intentional redesign is a feature: name it and follow [programming](../programming/SKILL.md) for implementation. Route large or cross-cutting structural work to [Solve open-ended tasks](../solve-open-ended-tasks/SKILL.md). This procedure is for focused-to-medium changes.

1. **Pin the behavior contract first.** Trace the affected subsystem, then establish a characterization test, snapshot, or equivalence harness that captures the current behavior before moving structure. If there is no coverage, write the pin before touching structure. Type checking and lint are not a pin.
2. **Name the structure the code is missing.** Apply [Model the domain](../principle-model-the-domain/SKILL.md). Leave clear, local code alone. The reshape must remove branches or invalid states, not add indirection.
3. **Name the target shape.** State what the module layout, types, and call graph would be if built today. Apply [Design core structure first](../principle-design-core-structure-first/SKILL.md) and [Redesign from first principles](../principle-redesign-from-first-principles/SKILL.md). If the target crosses a function boundary, use [Design code architecture](../design-code-architecture/SKILL.md) to settle the shape before the move.
4. **Subtract before you add.** Apply [Subtract before you add](../principle-subtract-before-you-add/SKILL.md): delete dead code, collapse one-caller wrappers, drop redundant validators, and remove orphan references before introducing the new shape. Make the [smallest complete change](../principle-prefer-smallest-complete-change/SKILL.md) that reaches that shape. Revert speculative cleanup.
5. **Move in small, behavior-preserving steps.** Keep the pin green after each step. For an internal API reshape, [migrate every caller and delete the old API in the same change](../principle-migrate-callers-then-delete-legacy-apis/SKILL.md), with no shim or parallel paths. Spot-check every rename in the actual files, including strings, prose, and back-references. Delegate mechanical edits to a permitted subagent using the configured refactoring model, with specific files, names being moved, and behavior to preserve. Match the worker's reasoning level to the job.
6. **Prove behavior is unchanged on the real artifact.** Apply [Verify at the real consumer](../principle-verify-at-real-consumer/SKILL.md). Compilation does not establish equivalence. For larger reshapes, compare old and new output, replay a baseline recording, or run the same smoke path against each version on the matching surface.
7. **Confirm the change is worth keeping.** Apply [Minimize reader load](../principle-minimize-reader-load/SKILL.md). If the diff makes nothing easier to understand, revert the refactor.
8. **Prepare small, ordered delivery units.** Use [Sequence verifiable units](../principle-sequence-verifiable-units/SKILL.md): subtraction, then reshape, then follow-on cleanup. Each behavior-preserving unit stays green before the next. When authorized, rebase into those commits and follow the [pull request workflow](../superstack/SKILL.md#pick-the-playbook).

**Reply:** What structure changed, which pin held, what proved equivalence, what became easier to understand, what shipped, and what was reverted. No new behavior.

See [OMP permissions](../superstack/ATTRIBUTION.md#authority-and-host-differences) and the [pinned source and MIT notice](../superstack/ATTRIBUTION.md#standalone-pstack-catalog).
