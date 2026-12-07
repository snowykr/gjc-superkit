---
name: reframe-with-domain-terms
description: "Teach the expert terms for a problem and rewrite the user's description with them."
disable-model-invocation: true
---

# Reframe the problem with domain terms

Start with the user's own description and the available files, code, or artifacts it refers to. Look at the work itself, not only a recap. Find the vocabulary that would change what gets built or how someone would investigate it. This is a read-only reframing exercise, not implementation.

1. If there are multiple plausible problems, give the two or three serious interpretations. For each, name the term for it and the observation that would distinguish it. Say which interpretation best fits what you saw and why.
2. Rank 8 to 12 terms by how much they would change the work. For each term, give a one-sentence plain definition, the specific part of the user's description it names, a link to a real project, paper, or system using it in that sense, and a concrete thing the user can ask an agent to do with it. Don't pad the list if there aren't enough useful, supported terms.
3. Pick two or three neighboring fields that solve the same kind of problem under different names. For each, explain what carries over, where the comparison breaks, and which terms are useful back here.
4. Name the overlooked requirements, failure modes, or tradeoffs that the new framing exposes. Distinguish plausible concerns from problems you actually found.
5. Finish with the rewritten description. Use the useful terms in context. Preserve the user's goal and constraints; do not insert an unmade choice as a requirement.

Open every citation and check that it uses the term in the sense you claim. Remove any citation you cannot confirm.
