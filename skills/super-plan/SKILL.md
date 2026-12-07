---
name: super-plan
description: "Writes one grounded, decision-complete work plan before implementation. Use only for an explicit super-plan request or a plan-before-implementation request; bare SUPER does not activate it."
disable-model-invocation: true
argument-hint: "<planning-request>"
metadata:
  short-description: Ground decisions, review the plan, and hand it to SUPER Run
---

# SUPER Plan

Produce one decision-complete plan. Use `doc/plans/<slug>.md` with its draft at `doc/drafts/<slug>.md`, or use [session-local native plan artifacts](references/full-workflow.md#native-plan-mode-artifacts) when native plan mode is active. Planning does not authorize product changes or delegated implementation.

Use the [host authority boundary](../super-loop/references/omp-contract.md) for model guidance, native permissions and execution modes. This workflow adds planning artifacts and evidence requirements.

## Ground and decide

Identify affected users or consumers, the requested ideal state (`IS-n`), and the gaps from current behavior (`GAP-n`), with reasons and cited evidence. Stay within the requested outcome: neither reduce it into an invented MVP nor add adjacent features. Record independently meaningful components, facts, decisions, scope IN/OUT and unresolved questions in the draft.

Research discoverable facts before asking. For each remaining fork, distinguish an evidence-backed ordinary default from an owner decision: a material product contract, external constraint, irreversible consequence or unapproved spend cannot be silently chosen. State the recommendation, its reason and what changes with the answer. Do not manufacture questions about constraints already settled by the request or repository.

For external evidence, use `web_search` for discovery and `read` for known static sources. Read `skill://browser` when the fact requires rendering, interaction or an authorized account view; read `skill://browser/references/source-evidence.md` for blocked, incomplete, historical or platform-specific sources. These conditional reads also apply on direct native skill activation; they do not select an execution workflow.

For delegated evidence gathering, give the child its exact source question, needed references, allowed reads and expected citations or captures. Apply [delegated page work](../browser/SKILL.md#delegated-page-work) to browser assignments within read-only planning permissions; unavailable required access remains an evidence gap.

Record `intent: clear|unclear` and follow the matching reference:

- [CLEAR](references/intent-clear.md): the outcome is known; ask only surviving owner decisions. An explicit request to be interviewed takes this path.
- [UNCLEAR](references/intent-unclear.md): research a concrete approach and surface reversible assumptions for veto; do not offload solution design to an interview.

If the distinction itself matters and remains ambiguous, ask one focused question. Use [stance calibration](references/stance-calibration.md) when presenting choices; it changes question form, not ownership or authorization.

## Approve, produce, review

Follow the [approach and approval gate](references/full-workflow.md#grounded-approach-and-approval) outside native plan mode, or the [native artifact and submission flow](references/full-workflow.md#native-plan-mode-artifacts) in native plan mode.

Outside native plan mode, use the existing [scaffold script](scripts/scaffold-plan.mjs), whose [templates](scripts/plan-templates.mjs) define the output schema. Preserve its section names, checkbox grammar and durable fields. In native plan mode, use the host's required format instead of the scaffold; carry the same decisions, dependencies, acceptance and review evidence in permitted sections. The executor must not need the interview context.

Plan independent work together, spell out shared resources and the reason for every ordering edge, and plan shared setup once. Cite the evidenced cause and exact scope of any retry, timeout, lock, skip or cap; if the cause is unknown, diagnosis blocks the fix. Require deterministic timing and fault checks where relevant. Apply the [dependency and evidence rules](references/full-workflow.md#dependencies-and-verification-evidence) in either plan format.

Adversarial **plan** review is default-on unless the user explicitly declines it. A high-accuracy/deep-review request sets `review_required: true`, including on an existing plan; answering more carefully is not a substitute. This reviews the completeness and feasibility of the plan, not a code diff. Use fresh read-only plan assessment under current OMP, not a code-review role selected for its name. Record the exact plan identity, findings and review result under the [plan review rules](references/full-workflow.md#gap-analysis-and-adversarial-plan-review).

## Deliver

Deliver the plan and review result under the [handoff contract](references/full-workflow.md#handoff). Carry any explicit execution request forward without treating plan creation as execution approval.
