---
name: programming
description: "Applies strict, modern language practice (typed errors, exhaustive match, tests that can fail) for Python, Rust, TypeScript, JavaScript, and Go. Use for work on .py, .rs, .ts, .js, or .go files, and whenever a test or spec file is written, reshaped, reviewed, or deleted: the four-question test authoring gate and the junk-test classes live here."
disable-model-invocation: true
---

# Programming

**You own this code.** Fit new behavior into the structure that is there and leave no duplicate or dead code behind. Report defects outside the changed code rather than widening the change.

## Before writing: load the matching references

Read the language README and the references it names for the work **before editing**. Each README owns that language's hard rules, library defaults, toolchain, scaffolder, and CI gate. Existing project choices take precedence over defaults. One-off scripts follow the same rules.

Before changing production behavior, read the existing tests that cover it, even if no test file needs editing.

Resolve these resources with `read` using `skill://programming/<relative-path>`, not the project working directory. For bundled commands, set `SKILL_DIR` to the observed absolute directory of this `SKILL.md` (OMP does not set it). Run them from the audited project's directory, using paths rooted at `$SKILL_DIR` for the scripts.

| Touching | Read |
|---|---|
| Python (`.py`, `.pyi`, `pyproject.toml`) | [Python README](references/python/README.md) |
| Rust (`.rs`, `Cargo.toml`) | [Rust README](references/rust/README.md). For `unsafe`, `*mut`, `*const`, `MaybeUninit`, FFI, `unsafe impl Send/Sync`, or a custom lock-free primitive, also read every file in [`references/rust-ub/`](references/rust-ub/README.md). |
| TypeScript / JavaScript (`.ts`, `.tsx`, `.mts`, `.cts`, `.js`, `.jsx`, `.mjs`, `.cjs`, `package.json`, TS/OXC configs) | [TypeScript / JavaScript README](references/typescript/README.md) |
| Go (`.go`, `go.mod`, `go.sum`, `.golangci.yml`, `Taskfile.yml`, `buf.yaml`, `sqlc.yaml`, or codegen inputs such as `*.proto` next to a Go module) | [Go README](references/go/README.md) |
| A test or spec file, or a change that adds, reshapes, reviews, or deletes a test | The language README plus the [four-question authoring gate](references/testing/README.md) and [junk-test classes](references/testing/junk-classes.md). |
| Log lines, logger setup, a new service entry point, or an error boundary | [Logging](references/logging.md). Use only the project's designated logger; don't introduce logging to a project that doesn't log. |

**Rendered UI.** Changes to an actual rendered web or native UI, including visible copy, layout, accessibility, or user-facing behavior, also require `skill://frontend` before the edit. It selects the platform workflow and hands off to `skill://visual-qa` on the real rendered surface. A `.tsx` or `.ts` suffix, a UI folder, or a behavior-preserving refactor does not by itself trigger these rules. Static changes still need rendered QA, not an async state table. Terminal UIs use their terminal workflow and `skill://visual-qa`, not web design rules.

## Before writing: simplify and choose the shape

**Debloat the proposed change, not the branch.** Apply the host's advertised pre-edit procedure, or read the [ordinary pre-edit procedure](references/pre-edit.md) if no route is advertised. Report unrelated cleanup instead of editing it. Reuse project tools for repeatable transformations or reproductions instead of writing a script by default.

- **Structural search and edits:** Use native `ast_grep` and `ast_edit` with their live schemas. The `$$$` capture is lazy and does not backtrack; reshape the pattern if it must split at a later match. Use LSP for symbol-aware changes, not a structural match that happens to spell the same name.
- **LSP recovery:** Check server status and the project's existing configuration first. An empty result while indexing or after startup failure is not proof of absence. Verify on a real source file before retrying the original operation. If the server is unavailable, report the gap and use read-only text or AST inspection where safe. Do not invent configuration schemas. Obtain explicit authorization before installing packages or changing user-level settings.

**Compare designs when ownership is at stake.** If a plausible design moves a boundary or changes who owns mutable state, or the same workaround keeps recurring, read [Compare design ownership](references/implementation-decisions.md#compare-design-ownership). A local function change needs no design document; a plan or comparison does not authorize product edits.

**Implement the rule, not the example.** Derive behavior from the actual input, configuration or state that owns it. Don't special-case a fixture, hardcode a result that should vary, duplicate live policy at a caller, or replace a failure with a success-shaped fallback. A documented protocol constant, supported compatibility branch, or validation at the owning boundary is not a shortcut. When a patch could pass only for the reported sample, use the [smallest discriminating check](references/testing/README.md#check-for-example-only-fixes), not a second test suite.

## Shared axioms

0. **Fix defects at their owner.** Trace the triggering input through the first incorrect decision and resolve plausible competing causes before choosing a patch. Use [root cause confirmation](../debugging/references/methodology/06-fix.md) when that trace or its proof is unclear.
1. **Give each design decision one owner.** A module earns its boundary by hiding a format, protocol, storage layout, or policy behind a smaller interface. A change to that decision should touch its owner, not every caller. Remove pass-through layers and split along the decisions the pieces hide, not along arbitrary line counts or execution order.
2. **Decisions in the core, effects at the edge.** Read [Boundaries and types](references/implementation-decisions.md#boundaries-and-types) when wiring external inputs or adapters. Inject time, randomness, and environment values from the edge; domain code need not depend on the I/O or mock it.
3. **Use types as proofs.** Read the same [Boundaries and types](references/implementation-decisions.md#boundaries-and-types) guidance when changing signatures, types or repeated branches enforcing one domain invariant. Do not replace clear local logic with a model for its own sake.
4. **Make state, failure, and resource lifetimes explicit.** Default to immutable data and treat parameters as inputs. Use typed errors, catch them only where handled or at a top-level boundary, and never swallow them. Release resources by scope; make concurrency structured and cancellable. Configure client timeouts and pool limits.
5. **Prove the behavior.** Before adding or reshaping a test, apply the [authoring gate](references/testing/README.md#before-writing-the-authoring-gate) at the real observable boundary. For a bug with a cheap executable reproduction, use a [reproduction-locked fix](../debugging/references/methodology/06-fix.md).

## Decision skills

Read the applicable procedure at the decision, not all of them upfront. When the host advertises an admitted native route for the same decision, use it instead of rereading an ordinary reference:

- Before choosing a recurrence prevention mechanism, read [Prevent a recurring mistake](references/implementation-decisions.md#prevent-a-recurring-mistake).
- Before choosing retry, replay, or resume behavior for a state-changing operation, read [Retry, replay, or resume a write](references/implementation-decisions.md#retry-replay-or-resume-a-write).
- Before assigning ownership or serializing concurrent writes to the same target, read [Concurrent writers](references/implementation-decisions.md#concurrent-writers).
- Before editing a public API, stored or wire format, or timing/lifecycle contract whose safety depends on existing consumers, read [blast-radius](skill://review-work/references/change-risk.md). Do not apply it to internal edits with no affected boundary.

## Code smells

Use the [code-smell reference](references/code-smells.md) for rationale, measurement, exception markers, and split examples. Stop and fix these or give a specific reason for carrying one:

- **Oversized source:** 200–250 pure lines (nonblank, noncomment) is the warning band; report it and propose a split if the next edit will add lines. More than 250 is a defect: split the touched unit before adding lines, except for rare indivisible units or pure data tables. Name the owning decision; don't split at a line count.
- **Parameter bloat:** More than three parameters, including arguments hidden in an untyped map, variadic list, or throwaway options object. Group related inputs in a typed domain value; justify genuinely independent inputs.
- **Redundant verification:** Don't re-read after a delete, write, insert, or setter to prove what the operation already guarantees. If it can fail silently, fix its contract. This is not a substitute for verifying the task at the real boundary.
- **Negative naming:** Name what is true (`isValid`, `canProceed`) instead of what is absent. Negation still fits guards and filters when that is the intent.

## Dependency upgrades

- Treat a `0.x` minor bump as breaking. Read the changelog and use the project's build and upgrade test gate before trusting it.
- Find the old version outside the manifest too: Dockerfiles, CI workflows, and docs can pin it separately.
- Never hand-merge a lockfile. Take one side whole and regenerate with the package manager.

## After writing: review before claiming done

1. **Measure each changed source file.** Use the language checker if it counts pure lines of code; otherwise use the [size measurement guide](references/code-smells.md#measuring-pure-loc). A passing rule audit without a line count is not a size check.
2. **Review the diff against the axioms, smells, and applicable diagnostics**, including the [logging rules](references/logging.md) if you touched logging or error handling. Report the checks and any specific exception you carried. If an in-scope smell fires, the review finds more than two issues, or the user explicitly requests behavior-preserving cleanup, use the [scoped structural cleanup procedure](references/code-smells.md#scoped-structural-cleanup); do not expand to a branch-wide pass.
3. **Review changed tests** against the [junk-test classes](references/testing/junk-classes.md). Use the project's test lint gate or the [bundled test check](references/testing/README.md#after-writing-test-your-test). Prove new or reshaped tests catch the intended regression; lint alone cannot do that.

Modified for OMP: the rendered-UI routing adapts [OMO v5.1.83 programming](https://github.com/code-yeongyu/oh-my-openagent/blob/69a1863a457da06fb64ae788e335bf272f1df406/packages/shared-skills/skills/programming/SKILL.md). The compact core and language-reference updates adapt [OMO PR #15043](https://github.com/code-yeongyu/oh-my-openagent/pull/15043) at [`bebc53af`](https://github.com/code-yeongyu/oh-my-openagent/blob/bebc53af3b2d6b988a995f25789f61c92490a36a/packages/shared-skills/skills/programming/SKILL.md). The upstream [Sustainable Use License 1.0 terms](../browser/LICENSE.md) are included in this distribution.

Design comparison, recurring-mistake prevention, and the added structural principles adapt pstack; see [pinned sources and MIT notice](../superstack/ATTRIBUTION.md).

For the example-only test guidance, see [attribution](../superstack/ATTRIBUTION.md#root-cause-and-fix-integrity).
