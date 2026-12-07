---
name: review-work
description: "Post-implementation gate review: root-owned real-surface QA and fresh independent review of the goal, constraints, code, security, context and QA artifacts."
disable-model-invocation: true
---

# Review work - Two-lane gate

Consult [the responsibility boundary](../super-loop/references/omp-contract.md) for model guidance, native modes and permissions. Run the gate only for an explicit completed-work gate review, not automatically on bare SUPER. A review-only request is read-only. An explicit “review and fix” request authorizes only minimal in-scope fixes for confirmed blockers, followed by fresh affected QA and review; it does not authorize unrelated refactoring, destructive actions, external writes or commits. The gate needs root-owned hands-on QA and fresh independent read-only review. Dispatch count and grouping follow selected model guidance and any explicit native mode; this workflow does not require a one-off task or prohibit a required native review group. Reviewers cannot delegate or replace root manual QA. Passing requires every applicable QA row verified PASS and a supported APPROVE receipt covering all required review scopes.

## Choose the review scope

For a targeted compatibility or blast-radius question, or a request to challenge a design, diff or suspected shortcut, use [change-risk](references/change-risk.md) without invoking the full gate. Return evidence about the requested premise or counterexamples, not an approval or edits. For an explicit completed-work gate, continue below; targeted risk work can inform the gate but cannot replace either lane.

## Phase 0 - Gather context and bind the scope

Collect original GOAL, every CONSTRAINT, BACKGROUND and conversation decisions; CHANGED_FILES, exact DIFF and final input identity; relevant neighboring FILE_CONTENTS or paths a reviewer can read; actual RUN_COMMAND and prerequisites; and CONTEXT_MINING. Recover these from conversation and repository first; ask only a material missing question after independent work.

Inspect git status --short, branch/base and the user's named scope. For uncommitted work review staged and unstaged diffs plus explicitly relevant untracked files. For a branch/PR discover the correct target branch/merge-base or user-specified commits; then collect that comparison. Do not assume main or HEAD~1, omit untracked changes, or change the working tree to manufacture a clean diff. Bind captures to HEAD plus working-content diff/digest and untracked inputs. A passing result belongs to this content, not just its commit id.

Locate actual run/test commands from project configuration and inspect relevant callers and docs/config. Mine scoped history and reverts, plus related issues/PRs when accessible. Record source -> finding -> why it matters. External messaging is never part of context mining. Do not browse unrelated code or expand the goal from tracker suggestions.

When a compatibility claim or disputed assumption could change the gate outcome, use [change-risk](references/change-risk.md) to choose a check against the real consumer and carry its evidence or unresolved risk into the applicable QA row.

A separate worktree is OPTIONAL when isolation is necessary and safe, not required for dirty local work. Prefer the current tree without branch switching. If using an owned review worktree, preserve uncommitted inputs explicitly, record ownership and leave user work intact. Never force removal, reset, checkout user files or remove the worktree while a child is using it. Worktree creation/cleanup does not authorize commits or destructive commands.

## Phase 1 - Root manual QA

Reuse already-captured real-surface proof only when it covers the FINAL content. A content change invalidates the affected rows; do not relabel older evidence. The root runs the actual user scenario, not an imagined success from tests.

| Surface | Proof |
|---|---|
| HTTP | Live endpoint request/status/headers/body and persisted state readback |
| CLI | Actual command, arguments, stdout/stderr/exit code and side-effect state |
| TUI | Actual rendered terminal and visual capture for color/layout/CJK claims; plain capture-pane is insufficient |
| Web | Read `skill://browser`; use native Eval browser actions under active host routing, semantic postconditions and screenshots. Use `skill://visual-qa/references/browser-setup.md` for scoped captures and console/network/HAR; authenticated criteria need authorized real-session relay/CDP. |
| Desktop | Native Eval `computer` (`help://eval/computer`) against the actual app, with fresh AX/state, action log and screenshot |
| Library/SDK | Import and exercise the real public API; result transcript/state |
| Data/migration/config/generated artifact | Read/diff resulting actual artifact and validate through its real consumer |

Generated HTML reports, charts and decks also use the Web proof row: open the actual artifact and inspect its rendered page, rather than treating a source read or successful generation as visual proof.

Cover happy path, changed path, relevant boundary/error/adversarial cases and cleanup/teardown. Web visual changes need desktop/mobile captures; paginated output needs every rendered page. Never clone a signed-in profile or wipe user browser state. If a renderer, auth, hardware or remote operation is unavailable, the row is UNPROVEN with the exact blocker; a curl response is not UI proof.

Create a root-owned QA matrix with criterion, scenario/action, expected, raw observed, PASS/FAIL/UNPROVEN/N/A, artifact path, invocation, content identity and cleanup receipt. Artifact paths must exist and be nonempty; include screenshots plus semantic assertions, not success prose. N/A requires a goal-specific reason; required blocked rows cannot become N/A. Store requested evidence privately when it contains auth/customer data.

Record verification selected under model guidance, applicable native modes and project requirements. Reuse current results that cover the final inputs; edits invalidate affected proof. Prose-only edits receive review without phrase/word-count tests; machine-consumed values may be validated through the real parser.

## Phase 2 - Fresh independent review

After QA capture, obtain fresh read-only assessment of the required scopes under the live dispatch contract. Code-diff review uses the advertised `reviewer`; repository vulnerability analysis uses `security-reviewer`. A plan, prose or artifact assessment outside those roles' advertised scope uses a compatible read-only worker. Preserve specialist native formats; custom JSON never justifies bypassing a matching specialist. Assessors cannot implement fixes, modify inputs, spawn agents or substitute for root QA. Supply self-contained scope/diff, goal/constraints/background, current input identity, history findings, relevant paths, QA matrix and existing artifacts. Missing required specialist capability is a gap. The single-assessment example below illustrates a compatible dispatch; adapt grouping to an explicit native mode rather than treating the example as a fixed count:

The receipt schema below belongs to the parent. Preserve the reviewer's raw terminal response and derive the receipt from its actual findings, assessment and coverage plus the parent's bound input identity and QA records. A native no-findings result is not automatically APPROVE: the parent must establish that the requested scope and applicable QA were covered. Do not invent a reviewer confidence, finding, checked criterion or approval that the response does not support. Missing substantive coverage leaves the gate INCONCLUSIVE; JSON formatting alone is not a failed review.

```js
const reviewReceiptSchema = {
      type:"object",
      properties:{
        verdict:{type:"string",enum:["APPROVE","REJECT","INCONCLUSIVE"]},
        confidence:{type:["string","null"],enum:["HIGH","MEDIUM","LOW",null]},
        summary:{type:"string"},
        contentIdentity:{type:"string"},
        goalBreakdown:{type:"array",items:{type:"object",properties:{criterion:{type:"string"},status:{type:"string",enum:["ACHIEVED","MISSED","PARTIAL"]},evidence:{type:"string"}},required:["criterion","status","evidence"],additionalProperties:false}},
        constraintCompliance:{type:"array",items:{type:"object",properties:{constraint:{type:"string"},status:{type:"string",enum:["ACHIEVED","MISSED","UNPROVEN"]},evidence:{type:"string"}},required:["constraint","status","evidence"],additionalProperties:false}},
        qaAudit:{type:"array",items:{type:"object",properties:{row:{type:"string"},status:{type:"string",enum:["VERIFIED","UNPROVEN","FAILED","NOT_APPLICABLE"]},evidence:{type:"string"}},required:["row","status","evidence"],additionalProperties:false}},
        blockers:{type:"array",items:{type:"object",properties:{criterion:{type:"string"},observation:{type:"string"},pointer:{type:"string"},fix:{type:"string"}},required:["criterion","observation","pointer","fix"],additionalProperties:false}},
        notes:{type:"array",items:{type:"string"}}
      },
      required:["verdict","confidence","summary","contentIdentity","goalBreakdown","constraintCompliance","qaAudit","blockers","notes"],
      additionalProperties:false
    };
await tool.task({
  context: "Review the final change and root QA recorded at local://submit-review-inputs.md. That artifact contains the original goal, all constraints, exact current diff/content identity, source paths, history findings and QA matrix with evidence paths. No writes or nested delegation.",
  tasks: [{
    name: "SubmitGate",
    agent: "reviewer",
    task: "TASK: Gate-review the completed submit change against the supplied goal/constraints and audit every QA artifact. Read skill://review-work and local://submit-review-inputs.md. DELIVERABLE: use your native review format for findings, assessment, evidence coverage and unverified criteria; the parent creates the workflow receipt. SCOPE: read-only paths and final diff recorded in the input artifact, no fixes or new product requirements. VERIFY: apply all eight checklist items in that skill; inspect every QA artifact, missing proof is unproven. STOP WHEN: the assigned scope and evidence are assessed and concrete blockers or remaining uncertainty are reported. Do not spawn agents.",
    solutionSpace: "Approval is uncertain; skeptically falsify the submitted claims using current code and artifacts, without judging hypothetical future designs."

  }]
});
```

Replace the example input artifact with the actual root-owned artifact, never a nonexistent prompt path. Pass context + tasks, with the specialist selector inside the task entry, never at the top level. Record requested role and actual resolved identity; do not invent category or model pins. The parent validates its normalized receipt against reviewReceiptSchema; confidence is null if the reviewer supplied none. Keep the raw response alongside the receipt and distinguish parent normalization from the reviewer's words. A valid schema alone does not approve a stale tree or nonexistent artifacts.

### Reviewer checklist (complete, not a subset)

1. Goal completeness: every explicit and directly implied requirement ACHIEVED/MISSED/PARTIAL with code/artifact evidence; no invented future requirement.
2. Constraint compliance: every constraint verified, specific violation blocks.
3. Behavioral correctness: trace the relevant changed scenarios and edge cases supported by concrete risks in the diff and its callers/contracts. Cover applicable empty, boundary, malformed, concurrent and failure paths; inspect races, leaks, off-by-one/null/error/rejection paths where they can occur. Tie coverage to the changed behavior and acceptance criteria, not a fixed scenario count; justify N/A rather than manufacture cases for prose.
4. Code quality: neighboring patterns, names, error handling, type safety without suppressions, hot-path cost, abstraction level, meaningful tests, public API/change hygiene. Apply the [fix integrity check](#fix-integrity) to changed behavior and checks.
5. Security: trust-boundary validation, SQL/XSS/command/path traversal/SSRF, auth, secrets/log exposure, dependencies/lock consistency, unsafe file/network handling relevant to the diff.
6. Missed context: history, issues, PR decisions, importing callers, docs/config and surrounding contract.
7. QA evidence audit: every artifact exists, proves its row and matches final inputs; identify uncovered criteria. Implementer claims are unverified until artifacts support them.
8. Scope: unrequested abstractions/speculation are notes unless they violate a stated constraint or behavior. Do not reject because another approach seems optimal.

The parent normalizes APPROVE only with complete evidence, no blockers and all applicable QA rows verified, supported by the native reviewer assessment. REJECT cites a violated goal/constraint/QA row -> observed failure/missing required artifact -> file:line/artifact -> exact fix. An unresolved tool/output contract is INCONCLUSIVE, not inferred approval. Style preferences and hypothetical future scenarios are notes.

### Fix integrity

Trace a bug fix to the owner of the violated invariant. Flag a downstream guard, retry or fallback when the original failure still reaches an affected caller or is reported as success. Trace a result that should vary back to its real input, configuration or state; distinguish a fixture branch, pinned answer or duplicated policy from a documented constant, intentional compatibility rule or valid boundary check.

Compare the changed tests and thresholds with the original requirement. Flag a new skip, removed assertion, suppression, stub, reduced workload or relaxed threshold when it removes proof of that requirement. A legitimate requirement or test correction can change checks, but the revised check must still reject a relevant violation. Name the requirement, the line or artifact and the counterexample; don't reject based on the shape of a patch alone.

Audit existing proof first. If a material suspicion remains, name only the missing distinction, such as [one input with a different required result](../programming/references/testing/README.md#check-for-example-only-fixes). The gate's root owns real-surface QA; the reviewer does not duplicate it. A source contradiction can establish a contract violation; a suspected runtime failure without proof remains unverified, not an observed failure.

## Phase 3 - Collect receipts and cleanup

Track actual returned assessment ids and their assigned scopes in the root's pending set. Retain terminal raw responses and normalize supported assessments into the parent-owned receipt; remove only terminal entries. Messages, acknowledgements, silence, timeout and running snapshots are not verdicts. Unsupported coverage remains unresolved. Do not replace a live assessor merely because it is slow.

After terminal failure or missing substantive assessment, retain current QA; permit at most one replacement for each failed assessment scope with the exact failure context. An explicit native review group does not reset this bound. Do not respawn merely because native output is not workflow JSON. Authorized fixes require fresh affected review with the delta and updated evidence. Report unresolved evidence or capability gaps as INCONCLUSIVE; accepting a disclosed gap does not turn it into PASS.

For review-only requests, root fixes require separate authorization; for an explicit review-and-fix request, apply only the minimal confirmed blocker fixes described above. Changed content stales dependent QA and approval. Run affected QA/checks and collect a fresh review after fixes. Stop only root-owned service/browser handles, preserve requested artifacts and cleanup receipts; optional owned worktree cleanup waits for terminal reviewer collection and must preserve user work. No force removal.

## Phase 4 - Verdict

- PASSED: every applicable QA row verified PASS, no required missing proof, valid fresh APPROVE, same content identity and empty pending set.
- FAILED: any QA FAIL or valid REJECT; failing rows first, then deduplicated blockers in fix order.
- INCONCLUSIVE: neither failed nor fully proven, including missing receipt/artifact, stale evidence or blocked required QA.

Report overall verdict; root QA outcome and reviewer assessment, confidence only when supplied, and the parent's normalized gate decision; content identity and evidence pointers; blockers with exact fixes; nonblocking findings grouped by quality/security/context; missing capabilities and cleanup status. A passing report stays short; never turn notes into unrequested work.

## Source

Ported from the upstream review-work workflow, checked 2026-10-08. Preserves the two lanes, context mining, eight-point audit, fresh leaf reviewer and evidence gate; replaces legacy dispatch tools, assumed HEAD~1 and mandatory worktree teardown with OMP ownership contracts.

For the anti-shortcut review sources, see [attribution](../superstack/ATTRIBUTION.md#root-cause-and-fix-integrity).
