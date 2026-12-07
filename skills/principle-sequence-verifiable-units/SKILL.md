---
name: principle-sequence-verifiable-units
description: "For multi-step work, break changes into small, independently checkable units and deliver them in the order that proves the result."
disable-model-invocation: true
---

# Sequence Work Into Verifiable Units

Order work as small units that each end in a state you can check. For dependent work, do not advance until the current unit's expected result is verified.

In a sweep, migration, or run of similar edits, each unit is a bracket: known-good state, one change, run the check, proceed. Run the per-unit check even when a tool does the edits. If the required check belongs to another role, hand off the unit and the check; don't report it as verified or advance dependent work without the result.

Deliver in the order that proves the work: the failing test first, then the fix; the subtraction before the reshape; the baseline before the treatment. For example, establish that the reproduction fails for the reported reason, make the fix, and rerun that reproduction before starting the next dependent change. If commits or PRs are authorized, stack independently checkable delivery units and leave each landed unit usable.

Respect the user's explicit order. A blocked check does not authorize starting a later ordered item.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
