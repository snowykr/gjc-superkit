---
name: check-and-diagram-formal-models
description: "Explain a TLA+ model or Lean 4 proof in Mermaid and report separately what an approved checker established."
disable-model-invocation: true
---

# Check and diagram formal models

Draw how a system changes state or how a proof is supported, in the reader's words. A request to draw a chart is not permission to run a checker. Start from the supplied model, proof, or existing run artifacts; label a diagram based only on reading as **not checked**. For an authorized formal check, use the project's already available, approved tool and the [formal-check procedure](../superstack/references/formal-check.md). If a required tool, trusted input, or permission is missing, report the missing part and still provide any diagram the source supports.

Keep three outputs distinct: **checker/proof audit evidence**, **Mermaid source**, and **optional rendered image**. A missing or successful image says nothing about a check. Superkit doesn't bundle the upstream runner, view loader, proof extractor, or render engine. The [pinned optional reporting tools](references/rich-report.md) describe richer outputs if they are separately available and approved.

## TLA+ — check the model, then draw the states

1. **Name the claim and scope.** Map model variables and actions to implementation events if applicable. Write agreed safety rules as `INVARIANT` entries; state temporal rules as `PROPERTY` entries with their fairness assumptions. Make `Next` a disjunction of named actions so traces can say which action fired. Decide whether a terminal state should deadlock. If it should not, model its permitted end-state action explicitly (for example, `Done == phase \in {"paid", "failed"} /\ UNCHANGED vars`) rather than disabling deadlock checks wholesale.
2. **Check the approved inputs.** Use the project's existing TLC command with its approved Java and `tla2tools.jar`; the usual direct invocation, from an isolated working directory with the model, config and required modules, is:

   ```sh
   java -cp "$TLA2TOOLS_JAR" tlc2.TLC -workers 1 -config Spec.cfg Spec.tla > tlc.out 2>&1
   ```

   Set `TLA2TOOLS_JAR` to the resolved absolute path of the approved local jar and use the approved Java binary. Record version, input identity, constants, constraints, checked properties, output and exit status. Use a bounded model. Keep a relevant negative control separate from the original when establishing a verification method.

   Where the installed version supports it, `-dump dot,actionlabels states.dot` supplies a state graph and `-dumpTrace json trace.json` supplies a violation trace. Check the local version's option contract before relying on either.
3. **Interpret TLC output before charting.** Report **completed within scope**, **counterexample**, or **incomplete**; a timeout or exploration error is not a pass. For each violated rule, state the harm and give a numbered path from the initial state, including any liveness loop or stuttering tail. Use shortest paths supported by the checked graph (ordinary breadth-first safety search, or a shortest path computed from a captured graph); don't label a temporal trace, reduced graph, or partial search globally shortest.

   A run that stops at the first violation has not established the remaining rules. When separately checking rules in a scratch config, record what you removed and keep the original outcome. With `VIEW` or `SYMMETRY`, arrows may hit representatives. With a `CONSTRAINT` or `ACTION_CONSTRAINT`, a boundary violation may appear in the trace even though exploration doesn't continue from that state or step. Replay any modeled bug against the real code one action at a time before calling it a product bug.
4. **Write `chart.mmd`.** Use `stateDiagram-v2` (flat, nested, or parallel regions as needed), with user-facing labels and guards. Merge equivalent transitions by their visible action, source and destination without narrowing guards. Split a state label when merging would hide a step the reader needs. Aim for **20 arrows or fewer** by coarsening labels first, then hiding whole arrows if needed. Preserve every counterexample state and edge, plus cycle and rule marks. Mark `breaks` when every underlying state violates the same rule and `mayBreak` when only some do; don't coarsen a `breaks` state into `mayBreak` or combine states that break different rules. Name the rule and affected state or region combination.

   Hide only whole displayed transitions; disclose removed edges, keep remaining states reachable, and retain an outgoing path from each remaining nonterminal state. If the full graph is too large or not captured, show the available counterexamples and label the graph partial. A diagram of modeled rules is not a diagram of the explored states.

## Lean 4 — audit the theorem, then draw dependencies

1. **Resolve the target and toolchain.** Name the fully qualified theorem and input revision. Read the project's `lean-toolchain` and use its resolved, approved local version for the native run. The optional upstream extractor has a separate exact pin: Lean `v4.34.1`. Do not change the project's pin to get charts. Lean elaboration can run macros, elaborators, tactics, and build logic: only evaluate reviewed project code and dependencies under an approved execution scope. Work in an approved scratch copy if the package tool can write build metadata. No toolchain activation, library fetch, or package setup is authorized by this guide.
2. **Gather proof evidence.** Use the project's approved check command. For a trusted standalone file, the already-resolved `lean Proof.lean` checks the file. For a trusted already-prepared Lake package, use the project's equivalent of `lake env lean Proof.lean` from the package root, with dependencies and toolchain already available and without allowing setup or downloads. Run `#print axioms Namespace.theoremName` in an authorized scratch copy or a trusted audit module importing the exact built target. Capture scoped diagnostics, the theorem statement, actual exit status, and its transitive axiom list. A successful build or closed goal alone is not a clean theorem audit.
3. **Classify before charting.** Under the upstream policy, a closed theorem with no gaps or unchecked native computation and at most `propext`, `Classical.choice`, and `Quot.sound` is a **clean audit**. `sorry`/`sorryAx`, a failing step, an open goal, a custom axiom, or a native trust path such as `native_decide` or `Lean.ofReduceBool` is an **audit finding**; state the extra assumption or open obligation, not that the theorem is false. Report a wrong version, missing theorem, extractor inconsistency, or unrelated elaboration failure as **incomplete**, not as proof success or theorem falsity. If only elaboration and axiom output are available, do not infer a complete tactic tree or a shortest dependency path from them.
4. **Write `lemmas.mmd` and, when evidence permits, `proof.mmd`.** Use Mermaid `flowchart TD` for both. Lead with the theorem, plain-English statements, and lemma arrows labeled “uses”; distinguish dependencies through definitions. Mark the shortest supported paths to gaps or extra trust obligations.

   In the proof tree, label branches by claim, new assumptions, lemmas used, and result: proven, unproven gap, failing step, open goal, or dependent on an unproven gap. Raw tactics are optional. A claimed dependency or branch needs source or extractor evidence. Fold clean detail if helpful; don't hide the target, failed steps, open obligations, custom axioms, native trust, or their impact. A diagram never replaces the project's build or axiom gate.

## Hand off

Lead with the actual checker/audit verdict or **not checked**, then give the Mermaid text or file and the regeneration command or manual steps actually used. For TLC, state bounds, omissions, hidden steps, and, for each observed violation, the rule in the user's words and its numbered path. For Lean, lead with the lemma graph, offer the proof tree as a drill-down, and list gaps, axioms, native trust, and hidden clean detail. Apply the reporter-specific size caps and output meanings only to the optional reporter, not to a native TLC or Lean run.

If an image is requested, render the already-produced Mermaid locally. Use the optional exact pin `pele@1.9.0` only if already available and approved; see [rich reports](references/rich-report.md) for its input/output contract. If unavailable or rendering fails, give the text and say why there is no image.
