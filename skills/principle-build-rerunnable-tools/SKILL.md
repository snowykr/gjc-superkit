---
name: principle-build-rerunnable-tools
description: "For non-trivial edits, migrations, analysis, or checks, deliver the smallest rerunnable tool that does or proves the work."
disable-model-invocation: true
---

# Build rerunnable tools

When the work isn't trivial, build the tool that does it (a codemod, script, generator, or rerunnable check) instead of doing it by hand. The bar is triviality, not repetition. Skip the tool for a couple of obvious edits. Reuse a suitable tool when one already exists.

- Do the first unit by hand, then prove the tool by rerunning it on that unit from the same starting state. Compare the results, then run it again on its own output to check that it is safe to rerun.
- A deterministic tool beats fan-out. When native delegation is available and allowed, put the recipe, verification contract, and scope limits in one skill or project reference. Require each delegate to read that same file before acting and keep it outside their authorized edit paths.
- Deliver a reusable file: the script, codemod, generator, rerunnable check, or delegate recipe, together with how to run it and what it proves. An explanation without the file is not the lever. Include it in the project when in scope, and include it in an authorized commit if the work outlives the session. Otherwise deliver the file separately where permitted or state why it could not be delivered.
- Build the smallest script that does or proves the job, never a framework. Tooling does not expand permission to perform the underlying work.

Source and license: [Superstack attribution](../superstack/ATTRIBUTION.md).
