---
name: super-graph
description: Graph definition, handoff and evidence contract for SUPER Graph; read before defining a run.
metadata:
  short-description: Phase graphs, file handoffs and recovery boundaries
---

# Graph and handoff contract

[The skill](../SKILL.md) owns run paths, node fields and recovery transitions. This reference defines what must be present in that state. Use current native OMP instructions for decomposition, role/model selection, capacity, dispatch and checks.

## Phase graph

Before starting, scout the actual work inline and record the phase deliverable, known needed stages, producer/consumer paths and evidence gates. A phase is the unit checkpointed by the owning plan or goal. Start with the smallest graph that covers the request; add nodes for additional work supported by findings, not a preemptive stage per item. Start another run when the phase changes, not merely because inputs arrive later.

Each node has a stable id, a self-contained assignment, `solutionSpace`, explicit read/write scope, acceptance evidence and `dependsOn`. Use one node per independently checkable piece; keep the change and its own proof together. Combine work that needs one coherent judgment or cannot split its write scope. Preserve optional routing metadata without treating it as an execution API. Concurrent write scopes must not overlap; an ordering edge or a single owner resolves shared-file work.

Audit ids, dependency existence and acyclicity. Every edge must represent an actual consumed output or write ordering. Chain related items independently; wait for the whole wave only when a downstream decision really needs all its results together. Where a later stage consumes a verified whole-wave digest, a reduction node can supply that digest rather than unnecessary all-to-all edges. Branch-specific consumers need only their actual upstream proofs.

## File transport

For every handoff record:

| Producer | Consumer |
| --- | --- |
| Exact absolute file path owned by this node | The same literal input path |
| Required report sections and size bound | The facts/sections it consumes |
| Evidence and source references | The check that rejects absent or invalid input |

`dependsOn` provides no data substitution. A downstream assignment must be usable without parent conversation or implied upstream context. Preserve the handoff file and its verdict before releasing its consumers. Missing files or unsupported claims block those consumers, not unrelated branches.

For large graphs, use bounded reports and staged reduction so downstream nodes consume verified digests rather than an unbounded set of raw outputs. Size clusters to observed runtime capacity and reducer input limits; record any split and its join point. There is no node-count quota or assumed capacity setting.

## Node records

Keep TASK, DELIVERABLE, SCOPE, VERIFY and STOP WHEN in the assignment when that is the host's brief format. For this graph, their load-bearing content is the node's output path/shape, exact owned files, dependency inputs and binary acceptance observable. The recorded artifact and verdict must establish the declared deliverable, not merely a successful worker return.

VERIFY carries the data behind each factual conclusion: `OBSERVED: <read URL | file:line | command and observed result>`. Conclusions must trace to a page or file actually read or a tool/command result actually observed; distinguish observations from inferences and their limits. Code shape or plausibility alone does not prove runtime behavior. Memory supplies a LEAD to investigate, never independent evidence. DEAD END decisions carry `PROBED: <searches/reads/commands and observed results>`; convergence and settled judgments link to the observations and probes establishing them.

## Verification

Before dispatch, define each node's acceptance and the final check that proves the deliverable against its owning criteria. The lead runs a straightforward check directly (for example, one test command or inspection of the actual artifact), then records its observable result and evidence in the ledger before marking the graph complete. Use a separate verification node only when justified: the check is substantial, has independent parts, needs a fresh context, or the user, repository or host requires independent verification. Name the reason, exact invocation or inspection, evidence path and observable pass/fail result. This changes who checks, not the required coverage or OMP's test/QA procedures.

For paginated deliverables, inspect every rendered page for clipping, broken pagination and other layout defects. File size, text extraction and sampling cannot prove page layout; use the [paged-media reference](../../frontend/references/design/print-paged-media.md#6-verify-by-rendering-every-page) for the applicable visual check.

## Research graph composition

When the actual requested work uses [SUPER Research](../../super-research/SKILL.md), that skill owns the journal, claim graph, EXPAND leads, convergence and report delivery gates. SUPER Graph owns only the phase graph and handoffs; do not duplicate the research journal or add a second goal.

Web harvest, expansion and verification assignments carry the research skill's [source-access contract](../../super-research/SKILL.md#collection-and-evidence-independence), not an assumption that the lead's loaded browser guidance reaches a node. Name `read`/`web_search` for static retrieval/discovery, [browser](../../browser/SKILL.md#delegated-page-work) for required rendered/interactive/account evidence, and [source evidence](../../browser/references/source-evidence.md) for blocked, incomplete, historical or platform-specific sources. Include the relevant skill paths, actual tool/backend prerequisites, authorization/state requirements and expected evidence in each applicable brief. A node without the required capability stays blocked or hands that observation to a capable owner; its snippet or public page cannot stand in for the required browser/account evidence.

Start with the topic's meaningful source territories and competing explanations, without an angle quota. Use a harvest node per distinct angle that merits separate ownership. Give an actionable lead its own expansion node only when it needs a separate handoff; the lead can close straightforward leads directly. Chain per item, not per full collection wave:

```text
harvest-<a> -> expand-<a>-<n>   (only for an actionable lead needing a node)
```

Each delegated node has its own handoff file under `<session-dir>/waves/<run-key>/`, named for the node (for example `harvest-<a>.md` or `expand-<a>-<n>.md`). Assignments carry resolved absolute paths; if the child is read-only, the lead persists its returned evidence at that path before releasing consumers. Harvest and expand return candidate claims plus EXPAND tails. The research owner alone reconciles those results and any verifier handoffs into the journal and claim graph.

Carry each claim's OBSERVED evidence and each DEAD END's PROBED evidence in the handoff files, including the probes behind a `none` EXPAND tail. Remembered assertions travel as LEADs. Before accepting a claim for synthesis, check the recorded observation, its source anchor or command result, and support within scope; record the counter-search verdict. The lead can perform simple checks directly. Where an independent lane is justified, a `verify-<cluster>.md` handoff covers related angles and records verdicts, sources and remaining leads; create per-angle or per-claim verification nodes only when the requested rigor justifies them. Each verifier depends only on the handoffs it checks. This does not waive SUPER Research's independent evidence, counter-search or adversarial gates. Reuse valid recorded evidence; reopen a source or rerun a check when the evidence is missing, inadequate or invalidated, or to establish required independent proof.

A missing tail or missing observation evidence leaves the affected claim or lane incomplete and holds its consumers. Obtain missing evidence through the actual host's result retrieval and steering contracts, or collect it directly within scope. If unavailable, preserve the gap as unresolved; a successful node return cannot substitute for evidence.

Deduplicate new leads against the whole owning journal, including duplicates and dead ends, and update the graph for newly discovered work that needs nodes. Apply the research workflow's expansion and convergence rules; the graph need not fabricate nodes for a lead check the owner performs directly. Failed or missing handoffs hold only their consumers within the run's attempt bounds.

Synthesize directly if the verified claim set fits the owner context. Add one reducer if synthesis needs its own bounded assignment, and cluster digests (normally at most 5k tokens each) only when input size or complexity warrants staged reduction. Preserve citations back to verified handoffs in the synthesis. Findings that change the graph are recorded revisions; a new checkpointed research phase gets a new run.

Adapted from [OMO v5.1.79 mass-ulw](https://github.com/code-yeongyu/oh-my-openagent/blob/822bd923038c88427b450744de75e0fa7d7401cd/packages/omo-senpi/skills/mass-ulw/SKILL.md) and its [sizing, research and verification guidance](https://github.com/code-yeongyu/oh-my-openagent/blob/822bd923038c88427b450744de75e0fa7d7401cd/packages/omo-senpi/skills/mass-ulw/references/planning.md).

## Attempt record

Record `ownerSession` as the lead's observed OMP session id and, when available, its transcript file; use the native session metadata, not a guessed id. A node starts at revision `1`, attempt `0`. A launch record in `ledger.jsonl` names the node, revision, next attempt, owning session, exact owned paths and handoff/acceptance inputs before calling the executor. Include the run key, node, revision and attempt in the worker assignment so a recovered transcript can be tied to this launch. Bind the observed handle per node as soon as dispatch returns (`sessionId`, `agentId` and `jobId` when supplied, transcript path when known). Keep the launch/return receipts in the ledger; the graph is a summary, not an authority for whether a process exists. Record inline completion directly, and map partial batch returns per item, never the batch's aggregate id to every node.

An intent without an unambiguous return means the launch might have happened, even if the graph still shows `pending`. Keep its attempt reserved and reconcile before sending another. Release the reservation only if the host establishes that no execution started. Ledger entries for later decisions name the same node/revision/attempt, state change, reason and observed result or evidence reference. Preserve old bindings as history, not control addresses; late results from superseded attempts never satisfy a newer revision. Record the verified input and artifact identities (for example file digests), acceptance verdict, failures, partial outputs, cleanup and held consumers. For revisions retain the changed definition and why dependent proofs were invalidated. A legacy bare handle with no launch binding is not a control address.

For individually steerable or cancellable nodes, use native `task` or a separately tracked Eval `agent()` handle if advertised. Eval/workpool handles and item ids are local to their runtime, not graph node ids. A pool's job is aggregate: never kill it to cancel one item or steer a pooled worker without proving which item and scope the action would affect. Use the live tool schema; graph fields are not task parameters.

## Operator controls

Resolve the existing run by graph path/key and the node when applicable; do not mutate an ambiguous target. Use the current OMP session's advertised controls for status, messaging, cancellation and result delivery. Before acting on a worker, match the owning session, current observed job or live worker, node revision and attempt to the ledger. Record unavailable controls, missing observations or refusals; do not substitute shell signals, another session or a different route around a refusal.

- **Status:** Use the graph, ledger and a one-off native snapshot to report verified, live/queued, blocked/unsettled and terminal nodes. Do not launch, wake or retry. A snapshot, stale output or acknowledgment is not a terminal result; wait or end the turn according to native result guidance.
- **Steer:** Name the matched attempt and keep its scope unchanged; tell the worker not to apply the clarification if that attempt ended. Do not send if a wake would exceed scope or budget. Waking an idle or parked worker on purpose is recovery: require a settled but unverified attempt, proven ownership, authorization and remaining attempt budget. Reserve the attempt in the ledger before sending and bind the observed follow-up. Record the actual response; if delivery or revival is uncertain, reconcile before sending again or relaunching. For authorized [live model or effort changes](../../super-loop/references/omp-contract.md#live-agent-model-controls), verify direct-child ownership and record the effective result against the attempt; it is not redispatch or settlement.
- **Cancel:** Record the target and reason and freeze its dispatch before acting. Target only its confirmed current execution (the follow-up if that is what is live), never an aggregate pool job for one item. For a run, apply this to each confirmed live node of that run only. Record the observed response and settlement/cleanup evidence; distinguish already settled from stopped by the request. Cancellation is not rollback: preserve verified outputs, account for partial files and side effects, and hold consumers of unverified results. If matching or settlement is unresolved, record the gap without claiming the work stopped. Leave unrelated siblings alone; cancelled nodes and runs never resume automatically.

## Reconciling after resume

Use the original owning session for inspection when available. Consult the current `omp --help` for resume and restore; native restore may continue interrupted work, but is not graph replay or a graph retry. Read the graph and ledger, then inspect the fresh task roster and delivered results before dispatch. For complete or cancelled runs, report the saved acceptance or cancellation/cleanup evidence without reopening work.

Stored handles and archives are evidence, not live control addresses. Rebind only with a fresh native observation that matches the current owner, revision and attempt lineage; append the new observation and binding before acting, even if the id is unchanged. The absence of a match does not prove writers or effects have settled. Transfer lead ownership only on current user direction after establishing the prior lead can no longer dispatch; record the transfer and reconcile outstanding work before dispatching overlapping writes.

Check current artifacts/diff and effect receipts against retained terminal results or the recorded transcript. Reuse unchanged verified nodes whose inputs, artifact identity and acceptance still match. Accept an interrupted attempt only after ruling out further writes and verifying its output for this revision. Do not relaunch after an ambiguous start or settlement; keep the [attempt reservation](#attempt-record) and record unresolved ownership, identity, effects or artifacts. Hold affected dependents and conflicting writers, not independent work. Once settlement and partial effects are accounted for, use the [run recovery bounds](../SKILL.md#recovery-and-resume) for any authorized replacement.
