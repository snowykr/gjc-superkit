---
name: principle-justify-measurements
description: "Before measuring or acting on performance or eval results, establish what the number counted, what limits it, and whether the effect exceeds noise."
disable-model-invocation: true
---

# Justify measurements

Before an authorized run, write down the decision, the result that would change it, and the expected noise floor. Once you have the required comparable samples, stop the measurement loop if the run-to-run spread exceeds the effect; report no measurable difference instead of claiming a winner.

- For performance, follow the standalone [benchmark checklist](../benchmark-checklist/SKILL.md).
- For an eval, check whether every run did the task, whether the gap holds across relevant trials and models, and whether the scenario matters. Name the limiting task, condition, or path from run evidence. List plausible other things the number might count—errors, skipped or cached work, an unexercised path, an untuned arm, noise, or a case too small to matter—and rule each out with evidence or leave the claim unresolved.

Keep the run count, spread, and observed limiter with the number. If you did not establish the limiter, say so rather than presenting a guess as an explanation.

## Audit an existing result

Audit an existing benchmark or eval result with [Eval Integrity](../eval-integrity/SKILL.md) in read-only mode; don't start new runs unless authorized.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
