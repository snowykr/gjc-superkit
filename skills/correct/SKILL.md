---
name: correct
description: "Use when asked to prevent a mistake from recurring or when the same mistake is observed in at least two cases. Enforce the invariant at its owner and check a real bad case against a comparable valid one."
disable-model-invocation: true
---

# Correct

Use this when the user explicitly asks to prevent a mistake from recurring, or when at least two observed cases violate the same invariant for the same reason. For an explicit prevention request, one real counterexample can establish what must be prevented; do not wait for another incident. If inferring recurrence, cite distinct observed cases from the affected code, relevant history, reviews, or regressions. One incident mentioned twice, or similar symptoms with different causes, do not establish a repeat.

For an explicitly scoped mistake audit, look for repeats in the relevant commits, reverts, review comments, agent instructions and workaround comments. Group by invariant and cause, not wording. Prioritize the most frequent proved classes in scope and keep their fixes separable. For a single correction, do not expand to a repository-wide audit.

1. Name the invariant, the supported behavior it must preserve, and where the mistake first becomes possible. Trace the actual input or change through its callers to the owner of that decision. Reuse one real bad input or change as the counterexample.
2. Pick the highest level that prevents the mistake at its source with the smallest change:
   - **Architecture:** Remove duplicate decisions, exposed internals, hand-synced sources, and obsolete paths that callers can copy. Give callers one supported route.
   - **Types:** Use a type or constructor that makes the bad state unrepresentable.
   - **Lint or CI:** If misuse still compiles, reject the precise pattern and name the file, type, or API to use instead. When known historical occurrences are outside the authorized fix, a new rule can reject additions without weakening any existing gate; report the remaining debt. Any exception must be supported by project policy, scoped to the offending line, and have a reason, an expiry and human approval.
   - **Tests:** Cover observable behavior the earlier levels cannot enforce. Reuse the owner test; fix ineffective or internals-only assertions, or remove them only as permitted by the [testing contract](../programming/references/testing/README.md).
   - **Guidance:** Document genuine judgment calls last. An instruction with no enforcement is not prevention.
3. In an implementation task, prove the enforcement with the real bad case and the closest comparable valid one. Show the former could get through or failed too late before, and is now impossible, rejected for the intended reason, or caught by the owner check. Show the latter still passes the same boundary and retains the supported behavior. Where CI owns the gate, use the same check locally and in any authorized CI run; report which actually ran. Stop once those observations establish the protection; do not pursue unrelated mistake classes.

If updating the project's instruction inventory was explicitly authorized, map each retained rule to its actual enforcement or label it judgment-only. Drop guidance made redundant by an invariant that can no longer be broken; do not add a second copy of the rule or persist a correction automatically. Report each class, the observed evidence, the level chosen, and why a higher level did not work.

For a retrospective or proposal, recommend the enforcement point and the bad/valid cases without editing. If the evidence does not establish the shared mistake (or a real counterexample for an explicit request), stop rather than adding a rule on suspicion. If proof cannot be run within scope, distinguish the missing check from demonstrated prevention.

**Use:** CSV and JSON import both accepted an empty recipient list, which failed later at dispatch. Put the invariant in the parser they share and have dispatch consume the parsed nonempty type. Replay one actual empty list and a comparable nonempty list: the empty list is rejected at import and the nonempty list still delivers. If only the CSV incident has happened but the user explicitly requests prevention, that one real input can justify the same owner-level protection if the source trace shows it owns the invariant.

**Do not use:** A user asks only to fix one broken import, and two log lines record the same empty-list incident. Follow the ordinary bug-fix workflow; the two lines neither prove recurrence nor authorize an instruction-file change.

## Source

Adapted from pstack's `correct`; see [Superstack attribution](../superstack/ATTRIBUTION.md).
