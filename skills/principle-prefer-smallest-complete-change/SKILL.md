---
name: principle-prefer-smallest-complete-change
description: "When refactoring or considering another abstraction, consolidate repeated decisions and make the smallest change that solves the problem."
disable-model-invocation: true
---

# Prefer the smallest complete change

- **Consolidate decisions.** Do not repeat the same choice in several places. Put it behind one source of truth and pass the result where needed as a simple flag, if a flag is sufficient.
- **Minimize the diff.** Prefer deleting a redundant choice, layer, or signal before adding one. Make the smallest change that solves the problem. Fewer lines beat “elegant” boilerplate, but not at the cost of clarity or a required contract.

**Check:** If two callers compute the same decision, have the owner compute it once and see whether the callers can use its result without adding a wrapper or threading new state through unrelated layers. If the decisions can diverge for legitimate reasons, don't collapse them for line count alone.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
