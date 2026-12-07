---
name: super-run
description: "Executes a written plan with Boulder ownership, task progress, bounded attempts and a durable evidence ledger. Activate explicitly for super-run or a request to run a plan."
disable-model-invocation: true
argument-hint: "[plan-name] [--worktree <absolute-path>] [--make-pr] [--ship]"
---

# SUPER Run

This explicitly selected workflow owns plan execution state and evidence; use the [host authority boundary](../super-loop/references/omp-contract.md) for model guidance, native modes and permissions. Bare SUPER does not select this workflow.

## Selection and options

```text
/super-run [plan-name] [--worktree <absolute-path>] [--make-pr] [--ship]
```

- `plan-name`: full or partial file stem under `doc/plans/`, or the exact approved native plan URI `local://<slug>-plan.md`.
- `--worktree`: reuse the specified existing task-owned absolute path for the first phase; record it in Boulder. Worktree creation and delivery follow current OMP authorization and repository rules.
- `--make-pr`: PR delivery, with a URL at handoff; merging remains a separate authorized action.
- `--ship`: implies `--make-pr`; requested delivery extends through CI/review resolution and merge, then task-owned worktree cleanup and `doc/` state synchronization. Current OMP authorization still governs each action.

Select an explicitly supplied approved native plan URI or the native-approved plan supplied inline for this execution request before searching `doc/plans/`. Otherwise read `doc/boulder.json` and select the supplied match or resume the single active or paused work owned by this session. With no active work, list `doc/plans/` and select the sole plan. Ask a focused selection question when multiple candidates remain. Read a local URI through OMP's read tool only when its authoritative inline copy is absent; never join it to the workspace path. Local artifacts belong to the current host session; a saved plan in a new session must use its actual saved path.

If explicit execution has no selectable, decision-complete plan, use [SUPER Plan](../super-plan/SKILL.md) and its mode-specific approval path, then continue here with the approved artifact. Require concrete ordered work, dependencies and acceptance criteria; native plans need no scaffold headers or checkboxes. Preserve the approved plan; this bootstrap authorizes prerequisite planning, not unrelated delivery actions.

## Durable ownership

Before implementation, create or update `doc/boulder.json`, preserving other works:

```json
{
  "schema_version": 2,
  "active_work_id": "<work-id>",
  "works": {
    "<work-id>": {
      "work_id": "<work-id>",
      "active_plan": "doc/plans/<plan-name>.md",
      "plan_name": "<plan-name>",
      "session_ids": ["omp:<actual-host-session-id>"],
      "status": "active",
      "worktree_path": null
    }
  }
}
```

Use the actual host session id with `omp:` prefix. Without an exposed id, leave `session_ids` empty and execute locally without claiming hook ownership. `worktree_path`, when used, is absolute.

For an approved native plan, set `active_plan` to its exact `local://` URI and add `execution_tasks` to this same work:

```json
"execution_tasks": [
  { "plan_ref": "Approach step 1", "status": "pending" },
  { "plan_ref": "Verification", "status": "pending" }
]
```

Derive the nonempty task set from all approved Approach steps and Verification obligations; each nonempty `plan_ref` identifies the actual section/step unambiguously. The example references are illustrative. Preserve the plan's dependencies, acceptance and task scope; do not invent scaffold waves or extra final checks. Keep the approved plan unchanged and record progress only here and in the existing evidence ledger. Create Boulder and the ledger after native approval restores write access. Native approval alone does not select SUPER Run: use this state only when the user explicitly selected this execution workflow, including an execution request that invoked prerequisite planning.

The plan, Boulder and `doc/ulw-execute/ledger.jsonl` are authoritative. Record the binding objective once in the ledger: plan path, end state, phase/task counts, delivery mode, acceptance criteria, constraints and WHEN TO STOP. Each plan wave has a phase entry derived from prior verified results, not a competing aggregate goal. Do not open a duplicate native goal or loop ledger. Native todos may mirror plan progress under current OMP rules.

## Task transitions

On entry or resume, use the selected plan's intact authoritative inline copy when supplied. Read the durable plan only when that copy is absent or no longer authoritative; do not reread a file merely to satisfy this workflow. Reconcile Boulder and the current ledger separately. For structured disk plans, count only column-zero checkbox rows with a task label (for example `1.` or `T2.`) inside `## Todos`, and final verification labels (for example `F1.`) inside `## Final verification wave`. Subheadings stay within their enclosing section. Ignore notes in other sections, unnumbered checkboxes, nested rows, comments and fenced examples. Only legacy simple disk plans with neither heading use their top-level checkbox list. For native local plans, count only this work's `execution_tasks`. The disk grammar is adapted from [OMO v5.1.79's plan checklist](https://github.com/code-yeongyu/oh-my-openagent/blob/v5.1.79/packages/boulder-state/src/plan-checklist.ts); structured plans do not fall back to counting unrelated rows.

- `- [ ]`: pending; eligible only when dependencies are verified.
- `- [x]`: acceptance criteria verified against recorded evidence.
- `- [~]`: terminal non-success for this run; never a satisfied dependency.

For native plans, these transitions mean `execution_tasks[].status`: `pending`, `complete`, `blocked`, respectively; these are the only allowed values. Every reference below to a checkbox, row, task count or final wave applies to those task records and the approved Verification obligations. Ledger `task` identifies the corresponding `plan_ref`. Record attempts, dependencies, gaps and evidence in the same ledger. Do not add requirements to or rewrite the approved plan; a material scope change requires renewed native approval. Follow-up work within approved acceptance uses another referenced task record, under the same attempt bounds.

Use the approved dependencies and write sets to select eligible rows; do not make a wave a barrier where the only required predecessor is already verified. Run shared setup once for its consumers. Continue ready independent rows when another row blocks. Mark direct and transitive blocked dependents `[~]` with `blocked by <id>`. Final Verification Wave rows instead check delivered work and report known gaps: a known `[~]` gap alone does not fail them or reopen the blocked row.

In-scope discoveries become follow-up checkboxes after the open checkpoint; include them in that checkpoint only when its acceptance depends on them. Out-of-scope defects remain findings. Do not use discoveries or final-wave feedback to re-queue `[~]` rows, except the single harness-repair follow-up below.

Append one JSON object per evidence/transition event to `doc/ulw-execute/ledger.jsonl`, with at least `event`, `plan`, `task`, `session_id`, `commands`, `artifact`, `adversarial_classes`, `cleanup`; checkbox entries also carry `attempt` and `checkpoint_opened_at`. Evidence identifies actual results and paths; adversarial entries record observed outcomes or reasons for non-applicability. Keep one state writer.

## Completion receipts and bounded attempts

Retain these receipt names and fields when recording delegated completion. They are workflow records, not tool parameters or a replacement for a specialist's native response format. Normalize only supported evidence under current OMP verification rules.

```json
{
  "DoneClaim": {
    "task": "<task id/title>",
    "changed_files": ["path"],
    "tests": ["exact command + result"],
    "manual_qa": ["artifact path"],
    "cleanup": ["receipt"],
    "risks": ["known risk or none"]
  },
  "AdversarialVerify": {
    "verdict": "confirmed | false-positive | needs-fix | needs-human-review",
    "failure_class": "none | product | harness",
    "evidence": ["observed source or explicit not inspected"],
    "repro": "exact command or steps when available",
    "confidence": 0.0
  }
}
```

`FullyDone` means a claim has confirmed verification and its acceptance evidence is present; only `confirmed` permits `[x]`. Missing or inconclusive evidence is not a pass. Applicable adversarial evidence includes risks such as `stale_state`, `dirty_worktree` and `misleading_success_output` when triggered by the task.

Browser acceptance uses `skill://browser` and native Eval under active host routing; `skill://visual-qa/references/browser-setup.md` supplies scoped captures and console/network/HAR evidence. Public managed Chromium is project-shared; signed-in criteria require an authorized real-session relay/CDP route, never a profile clone. Native desktop work uses Eval `computer` under the host's approvals. Optional relay setup is not an automatic prerequisite.

For a changed multi-screen UI flow, consider the visual QA [representative playthrough](../visual-qa/references/behaviour-evidence.md#representative-playthrough) without substituting it for the plan's acceptance matrix. When checks need a long-lived task-owned server, follow the [native service lifecycle](../super-loop/references/omp-contract.md#task-owned-services) and attach its cleanup or authorized handoff receipt.

For delegated browser acceptance, follow [delegated page work](../browser/SKILL.md#delegated-page-work); add the plan criterion, applicable capture matrix and `skill://visual-qa/references/browser-setup.md` to the brief. For source-only assignments, use the [source routes](../browser/SKILL.md#choose-the-connection-from-the-required-state).

For non-confirmed attempts, record the failing check and first error line, stripping volatile paths, timestamps, process/run ids and durations. Count attempts per checkbox across splits and resumes, from its first dispatch (`checkpoint_opened_at`). Bound the checkpoint at a consecutively repeated failure signature, the third failed attempt, or four hours open. A plan may adjust the numbers but cannot remove the bound; check elapsed time on resume and completion events.

At a bound, settle the attempt and mark `[~]` with the unmet gap and last evidence. Append an `unmet` entry describing what each attempt changed; propagate blocked dependencies and continue independent work. Below the bound retain `[ ]` with exact failure context.

If another attempt is still allowed after two distinct fixes based on one premise fail the same check, read [the failed-premise procedure](../debugging/references/methodology/failed-premise.md) before choosing or delegating that attempt. This does not lift a bound, restart paused work, or repeat a denied action.

A `harness` failure occurs before product behavior is exercised. Permit one repair attempt inside the checkpoint, excluded from failed-attempt count but not elapsed time. If it recurs, block the row and append one harness-repair follow-up checkbox. A blocked follow-up is reported, never appended again. Keep unverified changes out of delivery; inseparable shared changes remain a reported delivery blocker.

## Checkpoints, resume and close

After acceptance passes, change `[ ]` to `[x]` and append `task-completed`. A phase advances once its rows are verified or terminally blocked; record its evidence and gaps. Any delivery/worktree transition follows live OMP rules, with Boulder retaining the actual path.

For a dependency graph needing persistent node handoffs or recovery, use [SUPER Graph](../super-graph/SKILL.md) for that phase only. Its graph references this plan's objective; it does not create another goal or completion ledger.

On resume, reconcile Boulder, plan, evidence, attempts, elapsed bounds and actual retained work before proceeding. The installed hook may continue only active session-owned work: pending tasks, including final verification, or final reporting for all-checked work. Notifications never complete state. Blocked-only plans are not automatically reopened, even if Boulder still says active; finalize in the closing turn. `/stop-continuation` retains Boulder and evidence unchanged but stops this session's automatic turns; `/resume-continuation` explicitly requests eligible active work again. A work record whose own status is `paused` requires a separate explicit workflow resume; ordinary follow-ups do not lift either stop. See the [host continuation contract](../super-loop/references/omp-contract.md#continuation-and-evidence).

When no pending top-level row remains, finish the plan's final verification and requested authorized delivery. Mark Boulder `complete` only if every row is verified; otherwise mark `blocked` and retain the unmet evidence. The closing `ORCHESTRATION COMPLETE` block carries the plan path, verification commands, artifacts and cleanup receipts. For every `[~]`, name its gap and last evidence and state that the objective remains unmet. Ending orchestration is not success.
