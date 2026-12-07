---
name: principle-enforce-recurring-rules
description: "When an instruction or correction keeps recurring, enforce it at its owner where possible; otherwise clarify the judgment with a failure example."
disable-model-invocation: true
---

# Enforce recurring rules

If you catch yourself writing the same instruction a second time, or notice a recurring correction, ask what invariant the instruction protects. When it can be enforced, encode it as a lint, metadata flag, runtime check, or script at the owner of the decision instead of adding more text.

**Check:** Show a real violation the mechanism rejects and a comparable valid case it accepts. Once the structural fix demonstrably reaches the affected path, remove the instruction it replaces wherever that edit is authorized. Do not remove guidance that makes a distinct judgment.

If the lesson needs judgment and cannot be encoded, make the instruction more prominent and add an example of the failure mode.

For a recurring mistake that needs a scoped correction, see [Correct](../correct/SKILL.md). Do not rewrite policies or add enforcement outside the authorized scope.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
