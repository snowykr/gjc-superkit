---
name: principle-subtract-before-you-add
description: "Before editing source, tests, or behavior-bearing configuration, consider removal, reuse, and correction in place before adding another mechanism."
disable-model-invocation: true
---

# Subtract Before You Add

Apply this before the first edit on each implementation task. When new evidence changes the approach or the diff starts growing beyond it, read the full skill again before the next edit and revisit the choice. This is a decision before writing, not a cleanup pass. For explanation, planning-only work, or review without edits, do not start changing files.

1. Trace the actual input or requirement through the affected code and callers. Name the behavior that must hold and, for a defect, the first wrong state or decision and the code that owns it. If two plausible causes imply different fixes, distinguish them before editing.
2. Consider these options in order. Pick the first that completely solves the request without breaking a required contract:
   - **Remove:** Verify consumers, then remove dead code, redundant state or checks, and obsolete paths, layers, or references that cause the problem or that the change makes unnecessary. Where contracts allow it, make those cuts before building the replacement.
   - **Reuse:** Use a path or capability the project already has. Search for the behavior, not the name you were about to give it.
   - **Correct in place:** Change the existing logic at the owner of the behavior. Don't compensate at each caller for the same upstream error.
   - **Add only what is still missing:** Add the smallest justified behavior at its owner, not an extra layer over a broken path.
3. Before adding a guard, retry, fallback, special case, layer, flag, or dependency, tell the user in one line which removal, reuse, or in-place fix you ruled out and why the remaining behavior is necessary. For a straightforward deletion or in-place fix, decide and proceed without a separate checklist. If a real constraint outside your control requires mitigation, identify that constraint and make the remaining failure observable. Don't present mitigation as a root fix.

Cut to the necessary surface before polishing. Design for observed usage and the required contract; don't speculate with extra validators, parsers, or guards. In prompts, cut redundant instructions and excessive templates. When a reference contributes no unique content, migrate its consumers and delete it instead of leaving a stub. Follow [Audit agent guidance](../audit-agent-guidance/SKILL.md) for evidence before removing guidance.

Name `principle-subtract-before-you-add` and the concrete choice it changed or confirmed in the reply or existing handoff. Do not repeat a decision already explained there.

Example: If a request fires twice because two existing handlers register it, remove the redundant registration at its owner instead of adding downstream deduplication. If malformed input can actually arrive at a trust boundary, keep or add the required validation there; deletion is not a quota. Preserve supported callers, security and boundary checks, and unrelated work. Verify the original case and the nearest relevant case that must still work.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
