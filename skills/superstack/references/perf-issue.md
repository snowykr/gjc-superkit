# Perf issue

Diagnose a reported slowdown or regression by tracing the real workload. Fix it only when a fix is requested. Use the [benchmark checklist](../../debugging/references/methodology/benchmark-checklist.md) for measurement alone, [recorded trace forensics](../../debugging/references/trace-forensics.md) for an artifact-only diagnosis, or [Hillclimb](hillclimb.md) for sustained improvement against one metric.

## Capture and explain the baseline

1. Reproduce the problem on the real consumer with the smallest representative workload. Identify the actual launcher, build, runtime, inputs, and timed boundary. Use the matching control or instrumentation procedure from [Debugging](../../debugging/SKILL.md) to capture a baseline trace when authorized. Preserve the raw artifact and enough run conditions to repeat it. Use the benchmark checklist to vet the baseline before planning from it and every number used to judge the fix. Profile separately from reported timings if tracing perturbs them.
2. Follow the limiting interval or stack through the source to the code that owns the work. Use the trace to explain why the path is slow and what observation would confirm each hypothesis. Source inspection alone cannot establish a ceiling, a runtime cause, or a speedup. If the symptom cannot be reproduced or the trace is from the wrong surface, name the gap; don't tune a proxy.

## Performance mantras

Consider the cheapest change first, in this order:

1. **Don't do it.** Remove work whose result no consumer uses.
2. **Do it, but don't do it again.** Reuse a result when its validity holds.
3. **Do it less.** Reduce the amount or frequency of the work.
4. **Do it later.** Defer it until it is actually needed.
5. **Do it when they're not looking.** Move it off the path the user is waiting on.
6. **Do it concurrently.** Overlap independent work without changing its contract.
7. **Do it cheaper.** Reduce the cost of the work that remains.

For a one-off performance fix, stop at the first approach that meets the target with verified evidence.

## Verify each attempt and hand back

Plan one scoped fix from the trace. If it crosses a function boundary, use [Design code architecture](../../design-code-architecture/SKILL.md) before implementation. Delegate a bounded implementation only if useful and permitted by the host; the lead owns the measurement, diff review, and verdict even when a delegate made the edit. Follow [Sequence Work Into Verifiable Units](../../principle-sequence-verifiable-units/SKILL.md): inspect the diff and verify the result of each attempt before trying the next one.

Capture a post-fix trace on the same workload and surface. Compare the same intervals, stacks, or counters using the capture format's tools; link any reduced comparison back to the originals. Compare vetted timings and verify equivalent completed work and the applicable regression checks. Say whether the expected limiter moved. A wrong-surface, incomparable, or inconclusive result is not a pass; a faster number from less successful work is not a fix.

Report the baseline, post-fix number, and delta with units and workload, the observed limiter, artifact paths for both traces, and any failed or inconclusive proof. If diagnosis was the whole request, hand back the baseline and supported mechanism without a patch or invented post-fix number. Put the primary measurement and links in the PR body when a PR is requested; use [PR verification](pr-verification.md) for authorized PR work, and don't commit or publish without authorization.

Source: [pstack Perf issue at `c3fd8951`](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/poteto-mode/playbooks/perf-issue.md). [Attribution and license](../ATTRIBUTION.md).
