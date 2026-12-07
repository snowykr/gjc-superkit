---
name: run-parallel-work-batch
description: "Run a finite batch of independent coverage slices or competing attempts, then report observed results and gaps."
disable-model-invocation: true
---

# Run a parallel work batch

Use for one bounded batch of parallel work, not a new runtime, resumable graph, or additional authorization. Follow the [native dispatch and evidence procedure](references/native-dispatch.md) from framing through reporting. A partition measures coverage; a race chooses among attempts; a mixed batch must account for both separately.

For example, five packages against one manifest rule are five coverage slices: four valid passes and one dropout leave one required gap. Two independently proposed designs for the same contract are a race: choose or rank them by the agreed bar, without counting candidates as separate coverage.
