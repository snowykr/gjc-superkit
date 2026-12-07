# Formal checks and state diagrams

A request to draw a state transition calls for a diagram, not model checking. Show the important states, triggers, and guards using the requested format; use `skill://visualize` for a rendered local artifact when appropriate. Do not install a checker, use a remote renderer, or describe the diagram as verified. Use the procedure below only for an explicit request to check a property or to create or maintain a reusable formal verification method. A one-off property check does not authorize creating a skill.

## Check one property

1. Start in the area the user named or, when selecting a target, choose the most consequential promise examples rarely exercise rather than the easiest property to check. Name the relevant code, state the property and harm in plain language, and trace the actual contracts, callers, state owners, transitions, and error paths.
2. Choose the lowest-cost locally available, project-approved tool that answers the question: a state-space tool (often TLA+/TLC) for interleavings, a code-level verifier for arithmetic, memory or input properties, or a proof assistant where a finite bound cannot settle the claim. Record why it fits, its version, command, configurations, bounds, and assumptions. If the verifier or permission is missing, mark the formal result unverified. Where useful and authorized, run a generated-input check on the real code when no code-level verifier is available, rather than substituting a hand model of the function. Report that evidence as testing, not formal proof.
3. [Establish correspondence](#establish-correspondence) when the check is about real code. Run the authorized checker on the unchanged inputs with the stated property and bounds. If the check requires a [negative control](#calibrate-with-a-negative-control), keep that run and its evidence separate. A one-off check on provided inputs does not itself authorize a product mutation.
4. Report the property, engine, command, exact input identity, bounds and assumptions, observed outcomes, and what was not checked. A timeout, error, or exploration limit short of the stated scope is not a pass. Describe counterexamples as implementation-level events when correspondence holds. A completed model check covers reachable states within those model bounds, not all production behavior. A proof about an abstraction applies to implementation only to the extent correspondence is established.

## Establish correspondence

Map model state, initial conditions, transitions, guards, and the property to actual files and functions and the relevant runtime contracts. Treat steps as atomic only when the implementation makes them indivisible; allow real interleavings at the other boundaries, including failures or retries that can change the result. State what the abstraction omits and why those omissions are valid for the claim. Do not exclude the scenario the property is meant to detect. Replay a counterexample step by step before calling it a product bug; an impossible step diagnoses correspondence drift, while unknown feasibility stays unresolved.

## Calibrate with a negative control

Where authorized, isolate a real source change that removes a relevant guarantee or reorders a step. For a verifier that checks the code directly or derives inputs from it, run against the exact mutated source or regenerate its inputs from that source. For a hand-written model, first make the product change in scratch, then derive the model difference from the changed implementation. Cite the changed files, functions and steps and why the variant permits the modeled trace. Where a cheap authorized real-code replay exists, use it to corroborate the trace. A model checker checks the model; a source edit does not change that model, and a hand edit to the model alone neither mutates the product nor demonstrates what the altered product does.

Record the exact mutation, checker input and observed violation. Use the same property and comparable bounds for the unchanged and broken cases. A failed setup or a different violated rule is not the expected negative result; when a known baseline finding masks the control, report it and show the intended violation separately without treating that run as proof of the omitted rules. If only a model-level sensitivity check was possible, label it as such and state why the real-code control is missing. Drop all deliberate breaks and clean up owned scratch state without deleting retained evidence.

Use approved local tools and trusted inputs within authorized scope. No toolchain or dependency installation, remote renderer, product-tree edits, or publication is part of this technique.

See [attribution](../ATTRIBUTION.md) for source workflows.
