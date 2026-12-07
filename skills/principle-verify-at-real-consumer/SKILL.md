---
name: principle-verify-at-real-consumer
description: "Before declaring work done, verify the requested outcome on the real artifact or consumer instead of relying on proxies."
disable-model-invocation: true
---

# Verify at the real consumer

Verify every output by checking the real thing directly: run the feature, read the actual value, inspect the diff. Match the observation to the claim: a diff can prove an edit is present, not that a runtime feature works. Proxies such as file modification times, self-reports, cached output, or “it compiles” do not prove behavior.

When a check fails, confirm the observation method measures the intended work before blaming the system. Script the check when a deterministic comparison makes it repeatable. Keep evidence visible to the human, with sensitive data omitted, and commit it only when authorized and when the trail needs to be auditable.

**Check:** To verify that saving a setting works, read the value back through its real consumer instead of checking that the file's modification time changed. Use the smallest authorized check; if the required surface is unavailable, say what is unverified. For a completed-work gate, see [Review Work](../review-work/SKILL.md).

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
