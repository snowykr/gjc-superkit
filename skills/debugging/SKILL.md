---
name: debugging
description: "Diagnose runtime failures, test hypotheses, and verify scoped fixes."
disable-model-invocation: true
---

# Debugging

Start with the reported failure, existing code and logs, and the smallest safe reproduction. An investigation-only or debug-only request produces findings, not edits. An explicit “review and fix” or “debug/fix” request authorizes only the minimal root-cause fix within the named scope, plus its regression proof; it does not authorize unrelated cleanup, destructive actions, external writes, or commits. Preserve unrelated user changes and require the applicable authorization for those actions.

## Working loop

1. Identify the actual launcher, runtime, inputs and expected behavior. Inspect existing tests and logs before adding instrumentation.
2. Trace the trigger through the first violated invariant to the symptom, and identify the decision that owns it. A source trace can establish a deterministic mechanism; a disputed runtime cause needs relevant runtime evidence.
3. When the mechanism is still uncertain, run the smallest relevant experiment. Batch independent reads; serialize debuggee mutations. Re-observe process identity and stopped/running state before debugger actions.
4. When authorized to fix, use [root cause confirmation and a reproduction-locked fix](references/methodology/06-fix.md) for focused before/after proof where feasible. If local before/after evidence is not feasible, report the limit and verify what can be observed.
5. Remove only owned instrumentation and resources. Report observed evidence, remaining uncertainty and anything that could not be verified. Stop when the requested outcome and checks hold.

Keep a record of temporary files, processes, ports, scoped environment overrides and instrumentation before creating them; preserve requested evidence and verify cleanup. Ordinary code/log inspection and incidental CLI timing probes do not require a separate debug bootstrap, journal file, debugger, specialist tool or phase-reference read.

### Test the premise before trying another fix

When two different fixes fail the same check and rely on the same premise, stop before the next dependent patch and read [the failed-premise procedure](references/methodology/failed-premise.md). This also applies when the second failure arrives on a later turn or in a worker's evidence.

### Diagnose a recorded trace

For an existing profile, heap snapshot or spindump, use [recorded trace forensics](references/trace-forensics.md). An artifact-only diagnosis doesn't need a new capture or debugger attachment.

### Diagnose a performance issue, measure a change, or audit a claim

Use [Perf issue](skill://superstack/references/perf-issue.md) to diagnose a reported slowdown on the real path and verify a fix when requested. Use [Hillclimb](skill://superstack/references/hillclimb.md) for sustained, authorized iteration against one metric. For an authorized baseline, before/after measurement, or comparative verdict alone, use the [benchmark checklist](references/methodology/benchmark-checklist.md). For an existing claim, use the same checklist to assess the recorded evidence without running anything unless authorized.

## Load references only when needed

Start the investigation from the loop above; don't reopen references already read or load adjacent workflows. For unresolved native behavior, see the [OMP host reference](../super-loop/references/omp-contract.md).

Read the matching runtime reference **before attaching a debugger or instrumenting that runtime**, not merely because code uses that language:

Static operations have separate triggers: read [native binary](references/runtimes/native-binary.md) before analyzing a binary without trustworthy source, and read [bundled JS binary](references/runtimes/bundled-js-binary.md) before extracting source from a bundled application, even without debugger attachment or instrumentation. Ordinary source/log inspection and CLI timing probes do not trigger these reads.

| Runtime | Reference |
|---|---|
| Python | [python](references/runtimes/python.md) |
| Node.js, tsx, Bun or Deno | [node](references/runtimes/node.md) |
| Rust | [rust](references/runtimes/rust.md) |
| Go | [go](references/runtimes/go.md) |
| Native binary without source | [native binary](references/runtimes/native-binary.md) |
| Bundled application source extraction | [bundled JS binary](references/runtimes/bundled-js-binary.md) |

Read a specialist's reference only when the tool can answer a concrete hypothesis. Verify its installed capability before use; availability is not a reason to install or invoke it. For instrumentation or a task-owned process, use the common [setup](references/methodology/00-setup.md) and [cleanup](references/methodology/09-cleanup.md) guidance:

- Structured debugger launch/attach: [DAP](references/tools/dap.md).
- Browser reproduction or browser QA: [browser QA](references/tools/browser-qa.md); use the actual installed browser skills and real rendered surface.
- Native decompilation, debugging, crafted interactions or live instrumentation: [Ghidra](references/tools/ghidra.md), [pwndbg](references/tools/pwndbg.md), [pwntools](references/tools/pwntools.md), or [Frida](references/tools/frida.md), respectively. An unavailable tool is a capability gap, not evidence or a mandatory installation.

Retry a failed reproduction or investigation step only once with a changed, evidence-based setup. If it still fails, or runtime access remains unavailable, record the exact blocked gap and stop that branch; continue only with unrelated authorized work or explicit user-directed recovery. Never retry-to-green or turn an investigation-only request into a fix.

Use methodology references when the working loop cannot resolve that specific step, rather than reading one before every phase:

| Need | Reference |
|---|---|
| Complex environment or instrumentation ownership | [setup](references/methodology/00-setup.md) |
| Hypothesis design or parallel investigation contracts | [investigation](references/methodology/02-investigate.md) |
| Intermittent failure | [flaky triage](references/methodology/03-flaky-triage.md) |
| Two inconclusive rounds, with no direct probe left or independent reframing needed | [oracle triple](references/methodology/04-oracle-triple.md), then [escalation](references/methodology/05-escalate.md) if still unresolved |
| Regression proof or fix verification is unclear | [fix](references/methodology/06-fix.md) |
| Real-surface QA procedure is unclear | [QA](references/methodology/08-qa.md) |
| Cleanup ownership or final evidence is unclear | [cleanup](references/methodology/09-cleanup.md) |
| Runtime access is blocked or an extraction needs an independent verification oracle | [partial runtime evidence](references/methodology/partial-runtime-evidence.md) |

## Source

OMP-native adaptation of the debugging workflow and shared specialist guidance, checked 2026-10-08. Runtime and specialist references retain their operational safeguards; the entry provides an immediate working loop and loads detailed guidance only for the operation that needs it.

Shared-premise diagnosis is adapted from pstack's `principle-attack-the-premise`; see [attribution](../superstack/ATTRIBUTION.md#root-cause-and-fix-integrity) for backward tracing and causal-chain sources.
