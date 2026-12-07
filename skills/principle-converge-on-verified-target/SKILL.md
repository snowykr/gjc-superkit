---
name: principle-converge-on-verified-target
description: "For planned rewrites and migrations, converge on a verifiable end state without adding unnecessary transitional compatibility code."
disable-model-invocation: true
---

# Converge on a verified target

Use this for planned rewrites and migrations with explicit phase boundaries. Optimize for the intended, verifiable end state rather than preserving smooth intermediate states.

Keeping every intermediate step fully stable often creates temporary compatibility code that becomes long-lived debt. Converge on the target architecture and prove correctness at explicit verification boundaries.

- Prioritize end-state integrity over transitional stability. Intermediate breakage is acceptable only when planned, scoped, reversible, and allowed by the delivery contract.
- Declare where temporary breakage is acceptable. Keep it out of shared or delivered states that must remain usable.
- Keep high-signal checks for actively touched areas while migrating. At plan completion, require the relevant static and runtime checks to verify all affected contracts.

**Check:** For an internal API cutover, a private migration step may temporarily leave unmigrated callers if the plan allows it. At the delivery boundary, those callers must use the new contract and pass the affected checks. Don't add a temporary shim merely to keep a private intermediate edit green.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
