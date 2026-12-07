---
name: design-code-architecture
description: "Sketch and compare two designs before coding, then check the chosen boundaries during implementation."
disable-model-invocation: true
---

# Design code architecture

Use when an implementation could lock in the wrong types, module boundaries, or ownership. A mechanical change with a settled shape does not need this pass.

1. **Trace the affected systems.** Follow an actual input through its producers, consumers, state changes, and failure paths. Identify the contracts that must survive and the decisions the current design makes callers repeat.
2. **Compare real alternatives.** For a large or contested decision, including one that is hard to reverse, use [Arena](skill://arena) instead of sketching alone. Ask all candidates for the same design artifact and test the same traced caller and failure case. If the permitted independent runners or cross-judge are unavailable, report the missing phase and label any local recommendation provisional, not an Arena result. For a smaller decision, sketch two materially different designs. Show core types, signatures, module boundaries, and the owner of each mutable fact. Vary a real choice, such as ownership, rather than just changing names. Include an in-place correction if credible.
3. **Choose the design.** Prefer one owner per fact, one established path for each operation, and the least knowledge required of callers. Explain the deciding tradeoff and name the observation that could overturn it.
4. **Stay involved through implementation if requested.** Review the first caller and the point where state is written. If multiple callers need the same workaround or an invariant has acquired a second owner, revisit the sketch rather than adding another exception. Verify the chosen contract at its consumer.

Return the alternatives, the selected shape and why, and the main caller or migration risk. A design-only request ends at the design and recommendation, not a source edit.
