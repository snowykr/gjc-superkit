# Benchmark checklist

Use this for an authorized baseline, before/after comparison, speedup or regression claim, hillclimb harness, or adoption decision. Measuring does not authorize optimization edits, paid runs, or changes to shared systems. To assess an existing result, apply the questions to the recorded evidence without running it again; mark any missing controls or measurements as gaps.

A requested quick ballpark can use one labeled run: check questions 4 and 7, and investigate further only if the result looks wrong. A choice between options is never a ballpark.

## Before timing

- Fix the claim and decision first: for example, “Export is 30% faster at p50 on 60,000 rows.” Name the metric and unit, the smallest meaningful effect, and what completed, correct work looks like. Read what the harness times, counts, and ignores.
- Use the smallest realistic workload that exercises the user's path. Record input identity, size, concurrency, and starting state. Match the harness, timed boundary, machine, runtime, versions, and cache policy except for the variable under test.
- Check host load relative to available cores (for example, `uptime` and the host's core-count command). If unrelated load cannot be removed within scope, interleave the sides and disclose the noise.

## Seven questions

1. **Why not double?** Name the limiter from run evidence, not from source alone. Use relevant CPU, I/O, runtime profile, or syscall evidence and map it to the source. Check the load generator too: if it saturates first, the number describes the generator, not the target. Explain a flat result with observed limits before dismissing the change. Profile in a separate run so its overhead stays out of reported timings.
2. **Was it tuned?** Give each side equivalent production-relevant settings: release builds, flags and environment, batching, transactions, indexes, pools, and realistic cache state. If a setting accounts for the limit, tune within scope and measure again. If you cannot tune an arm comparably, report only the observed configurations. An untuned arm cannot settle an implementation or adoption choice, even if that is how the option ships today.
3. **Did it break limits?** Compare throughput with CPU, disk, and network capacity and the gain with the changed code's share of the work. Removing 10% of original elapsed time reduces latency by at most 10% (about 1.11× speedup), with the rest unchanged. A result past a limit warrants investigating whether the timer counted a cache, a no-op, or different work.
4. **Did it error?** Count attempts, successful completions, failures and non-success responses, retries, timeouts, and skips per arm. Check outputs or downstream effects against the same acceptance criteria. If the harness lacks these checks, add them only within scope or report the evidence gap. Report failed or invalid runs and why; do not drop them silently or count rejections as useful throughput.
5. **Does it reproduce?** For a comparative verdict collect at least five comparable samples per side. Alternate A/B with matched warmup or reset to account for lazy initialization, caches, and drift. Report run count, median, and range. For a close call use the harness's statistics or a test suited to the sampling design, such as a rank-sum test for independent samples. An effect within run-to-run variation is not a measurable difference.
6. **Does it matter?** Pair a microbenchmark with the real path a user waits on at realistic size and concurrency. Report the component's share of total time. If the end-to-end check is unavailable, limit the claim to the microbenchmark.
7. **Did it even happen?** Show that the intended work finished inside the timing boundary: verify the request reached the server, the data was read or written, and the result was used, as applicable. Await asynchronous work and consume lazy results. An early return, skipped rows, different cache path, or discarded result is not a speedup for equivalent work.

## Use and report the result

Vet the baseline before planning from it and every number used to judge the change. For a [Perf issue](../../../superstack/references/perf-issue.md), vet the before/after measurements alongside the real traces. For [Hillclimb](../../../superstack/references/hillclimb.md), vet the harness before it is frozen and require completed-work and error counts for each comparison. Those playbooks own diagnosis, changes, and stop rules; a measurement-only request stops at the measured result.

Lead with **faster**, **slower**, **no measurable difference** (valid comparison within variation), or **inconclusive**. A claimed difference is inconclusive if work or errors were not checked, the sides did not do equivalent successful work, a side was untuned for the comparison, or the limiter is unknown. Name the gap.

Put one primary number with units in the summary or PR body. Link raw runs or notes with the exact command, inputs and conditions, work and error counts, run count, median and range (or the labeled single sample), observed limiter, and plausible explanations not ruled out.

Source and license: [Superstack attribution](../../../superstack/ATTRIBUTION.md#standalone-pstack-catalog).
