---
name: test-first-bug-fix
description: "Prove a bug with a focused check that fails before the fix and passes after it when a cheap local regression path exists."
disable-model-invocation: true
---

# Fix a bug test-first

Use when asked for TDD, a failing test, or a regression test, or when the defect has an obvious cheap test path. The deliverable is evidence that a check detects the defect at its real boundary. Don't create a large harness just to follow the sequence.

1. **Name the defect.** Trace the triggering state or input to the owner and state the expected observable behavior. Read nearby tests. Use the [test authoring gate](../programming/references/testing/README.md#before-writing-the-authoring-gate) to decide whether to reuse, extend, or add a test.
2. **Go red first.** Use the narrowest existing test boundary. Run the same test, inputs and assertions intended for the fixed code on the unfixed owner. Confirm it fails for the expected contract violation, not a syntax error, fixture issue, or unrelated assertion. If it passes, fix the reproduction before changing implementation. Assert user-visible behavior or a real invariant, not a mock echo or a copy of the current implementation.
3. **Stop at the requested deliverable.** If the user asked only for a failing test or reproduction, leave production code unchanged and hand back the demonstrated failure. If the user asked for the fix, make the smallest correct production change at the owner. Rerun the identical check, and a nearby valid or contrasting case when needed to rule out an example-only fix. Don't adjust assertions to fit a wrong result. A deterministic red/green pair already proves the test can fail; don't recreate the same failure with a mutation.

If a retained test would need a new production seam, brittle timing, expensive setup, or inaccessible data, use the smallest feasible executable check instead: a targeted script, a real CLI/HTTP invocation, or a focused UI drive. Prefer that to a bad retained test. If the user explicitly asked for a test and you can't deliver one, name what's missing rather than silently substituting.

For a flaky defect, make the check deterministic where possible and state the signal it captures. Do not weaken existing assertions unless the intended contract genuinely changed and you can show why. Preserve the focused regression before considering sibling coverage of a broader failure class.

Report the test or reproduction, its command, and the observed failure. For a requested fix, also report the green run and any nearby behavior exercised. If a required run was unavailable, name the missing evidence and the closest check you actually ran.
