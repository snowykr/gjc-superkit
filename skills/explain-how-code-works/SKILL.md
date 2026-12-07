---
name: explain-how-code-works
description: "Explain how code works, where behavior belongs, and which contracts hold."
disable-model-invocation: true
---

# Explain how code works

Read the code to give a senior engineer unfamiliar with this part of the project a mental model they can use to start working in it. Do not change it. If the question could refer to several paths, state your interpretation and proceed so the user can redirect you.

1. Start with a real input or entry point. Follow it through the code that owns the decision and across relevant process, module, or storage boundaries. End at what the caller or user sees. Trace the exact path for the case they asked about rather than listing all the machinery nearby.
2. Name who owns each important state change. Explain inputs, outputs, invariants, and relevant failure branches. For a placement question, show which layer already owns the rule, how its callers depend on it, and why that supports the recommended placement.
3. Lead with the mental model, then walk the example. Cite the key source locations and separate code-derived behavior from anything actually observed at runtime. If a branch cannot be settled from the available evidence, say which one and why.

When permitted, give one native read-only delegate the user's question and the brief above. Ask them to explore and write the explanation in one pass, not return notes for you to rewrite. Present their account with only light edits for clarity or conversation context. If that delegation is unavailable, do the work directly. For historical motivation rather than the mechanism, use [design rationale](../explain-design-rationale/SKILL.md).
