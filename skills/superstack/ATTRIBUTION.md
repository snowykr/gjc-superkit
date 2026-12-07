# Superstack attribution

Superstack adapts workflow guidance from [backnotprop/pstack](https://github.com/backnotprop/pstack)
at commit [`c81f1bf680803f9e3f0cade6adb62593f43fb61f`](https://github.com/backnotprop/pstack/tree/c81f1bf680803f9e3f0cade6adb62593f43fb61f).
Copyright (c) 2026 Lauren Tan. The [MIT license at that revision](https://github.com/backnotprop/pstack/blob/c81f1bf680803f9e3f0cade6adb62593f43fb61f/LICENSE)
is reproduced in [LICENSE.md](LICENSE.md).

The integration map below records the current owners of guidance from the initial port. Source IDs
resolve to `<id>/SKILL.md` in the [initial pinned skills tree](https://github.com/backnotprop/pstack/tree/c81f1bf680803f9e3f0cade6adb62593f43fb61f/skills), unless the standalone catalog section records a newer pin.
The playbook files are in the [pinned `poteto-mode/playbooks` directory](https://github.com/backnotprop/pstack/tree/c81f1bf680803f9e3f0cade6adb62593f43fb61f/skills/poteto-mode/playbooks).

| Superkit owner (under `skills/` unless noted) | Adapted guidance |
|---|---|
| `superstack/SKILL.md` and repository template `prompts/superstack.md` | `poteto-mode` and its playbooks, `poteto-help`, `figure-it-out`, `principle-guard-the-context-window`, `principle-never-block-on-the-human`. Required-slice coverage accounting, not dispatch or racing, from `swarm`. |
| The separate framing and explanation skills in the catalog | `how`, `why`, `teach`, `in-your-own-words`, `sharpen`, `reframe` (initially combined in a Superstack reference). |
| `superstack/references/compare.md` | The comparison portion of `arena`, the Prototype and Eval playbooks, and `principle-exhaust-the-design-space`. |
| `arena/SKILL.md` | `arena` framing, parallel fan-out, independent cross-judge, base selection, grafting and final verification. OMP owns model, tool and workspace selection. |
| `recall/SKILL.md` | `recall` prior-work reconstruction with scoped native archive and shared records. |
| `run-parallel-work-batch/SKILL.md` with `run-parallel-work-batch/references/native-dispatch.md` | `swarm`: framing, one fan-out, partitions and races, and one evidence-backed report. OMP supplies dispatch, role and model selection, and lifecycle. |
| The separate prose and handoff skills in the catalog | `unslop`, `technical-writing`, `bro`, `ketchup`, and `show-me-your-work` (initially combined in a Superstack reference). |
| `skill-authoring/SKILL.md` | The Authoring a skill playbook and `automate-me`; separately invocable in Superkit. |
| `create-verification-skill/SKILL.md`, `maintain-verification-skill/SKILL.md` | The named upstream live verification skills, with their respective creation and maintenance phases. |
| `create-formal-verification-skill/SKILL.md`, `maintain-formal-verification-skill/SKILL.md` | The named upstream formal verification skills, with their respective creation and maintenance phases. |
| `superstack/references/formal-check.md` | Shared property-checking technique for the formal verification skills and the checking portion of `statechart`. |
| `superstack/references/pr-verification.md` | The Shipping and Babysit playbooks: contiguous verified stack, current-input proof, and evidence-based review thread triage. |
| `trace-forensics/SKILL.md` | The Trace forensics playbook: reduce a recorded artifact, follow the diagnostic signal, and bind it to the captured source. Separately invocable in Superkit. |
| `benchmark-checklist/SKILL.md`, `principle-justify-measurements/SKILL.md` | `benchmark-checklist` and `principle-explain-the-number`. |
| `superstack/references/perf-issue.md`, `superstack/references/hillclimb.md` | The Perf issue and Hillclimb execution playbooks; both use the standalone checklist as their measurement gate. |
| `review-work/references/change-risk.md` | `blast-radius`, `interrogate`. |
| `programming/SKILL.md`, `programming/references/typescript/README.md` | `architect`, `typescript-best-practices`, `principle-foundational-thinking`, `principle-model-the-domain`, `principle-redesign-from-first-principles`. |
| `principle-attack-the-premise/SKILL.md`, `principle-make-operations-idempotent/SKILL.md`, `principle-separate-before-serializing-shared-state/SKILL.md` | The respective `principle-` leaves, read at the affected decision. |
| `correct/SKILL.md` | `correct`, `principle-encode-lessons-in-structure`. |
| `principle-subtract-before-you-add/SKILL.md` | `principle-subtract-before-you-add`, applied before any code change rather than reserved for cleanup. |
| `principle-migrate-callers-then-delete-legacy-apis/SKILL.md` | The same-named upstream principle and the internal cutover portion of the Refactoring playbook. |
| `refactor/SKILL.md` | The eight steps of [pstack Refactoring at `c3fd8951`](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/poteto-mode/playbooks/refactoring.md). |
| `review-session-for-skill-improvements/SKILL.md` | pstack `reflect`: active-session lessons and proposed skill edits. `reflection/SKILL.md` is the distinct native Mnemopi workflow; it shares the durable-evidence triage, not the `reflect` invocation. |

The guidance is rewritten for OMP's skills, permissions, and workflow ownership. It does not redistribute upstream scripts, agents, model setup, or external service integrations. Existing Superkit skills retain their own attribution and licenses.

## Standalone pstack catalog

The [standalone pstack catalog](references/pstack-catalog.md) maps the work skills and principles
from [pstack `c3fd8951`](https://github.com/backnotprop/pstack/tree/c3fd8951cf011a176f0885005688110bc66e4f8d/skills).
The catalog shows the original source IDs beside renamed Superkit IDs. The ports follow the
pinned workflow's decisions, phase order, evidence and output while using native OMP tools
and permissions. Skill bodies stay on demand, including skills previously available only
as absorbed guidance.
`poteto-mode`, `poteto-help`, and `setup-pstack` are not shipped as skills: use the existing
Superstack entry point, the catalog, and OMP's native configuration respectively.

- [Benchmark checklist](../benchmark-checklist/SKILL.md) adapts the pinned [checklist](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/benchmark-checklist/SKILL.md). The separate [Perf issue](references/perf-issue.md) and [Hillclimb](references/hillclimb.md) workflows adapt the pinned [Perf issue](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/poteto-mode/playbooks/perf-issue.md) and [Hillclimb](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/poteto-mode/playbooks/hillclimb.md) playbooks. [Justify measurements](../principle-justify-measurements/SKILL.md) adapts [Explain the Number](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/principle-explain-the-number/SKILL.md) and retains the separate audit route.
- [Migrate Callers Then Delete Legacy APIs](../principle-migrate-callers-then-delete-legacy-apis/SKILL.md) adapts the pinned [principle](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/principle-migrate-callers-then-delete-legacy-apis/SKILL.md) and the same-wave cutover from [Refactoring](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/poteto-mode/playbooks/refactoring.md), with OMP's compatibility and test-retention proof.

For each port, look up `<original-id>/SKILL.md` at the current revision. The current upstream
[MIT license](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/LICENSE)
is reproduced in [LICENSE.md](LICENSE.md). The new skills use OMP for role selection, permissions,
and execution. [`unslop`](../unslop/SKILL.md) and its [implicit-invocation metadata](../unslop/agents/openai.yaml) ship unchanged from the pinned upstream directory. In OMP, both `/unslop` and `/skill:unslop` are explicit prose workflows and grant no tools or goal ownership. This does not install or ship pstack's Cursor agent configuration, autonomous
PR runtime, or Statechart renderer and checker toolchains.

### Moonshot

The standalone [Moonshot skill](../moonshot/SKILL.md) adapts [Henry2012/Moonshot Engineering at `d45569b`](https://github.com/Henry2012/moonshot-engineering-skill/blob/d45569b31fc9b25c3630260e016fefc62fe5d748/skills/moonshot-engineering/SKILL.md). Its [MIT license](../moonshot/LICENSE.md) is reproduced with the skill. Superkit keeps the `moonshot` ID and routes only the four explicitly requested engineering modes. The native [`moonshot-task` worker](../../agents/moonshot-task.md) adapts those modes to bounded delegated work; OMP still owns permissions, task dispatch, and model selection. This replaces the earlier adaptation of [Likely7/Moonshot-skill at `a5f6d56`](https://github.com/Likely7/Moonshot-skill/blob/a5f6d5612632a0c44af8dd2509ff695431b5a67d/skills/moonshot/SKILL.md).

### Authority and host differences

The ports preserve the decision and evidence requirements, not pstack's authorization defaults. Reading a playbook does not grant tools or expand the user's scope. Keep the native OMP role, tool, model, workspace and approval contracts; never work around a denied action.

| Area | Intentional OMP difference |
|---|---|
| pstack-derived skill access | Unlike upstream's explicit-only metadata, Superkit admits the skills in its pstack catalog only while Superstack is active on the main branch or for a turn explicitly using its keyword. This gates OMP's command catalog, direct invocation, and reads; it does not change OS file permissions or remove copies already delivered to a conversation. |
| `refactor` | Invocation authorizes no extra access. Use OMP's permitted native delegation and configured roles, models, and reasoning levels; pstack's default worker model is not imposed. Do not change settings, install a worker, or bypass a denied delegation. Preserve unrelated work. Rebase, commit, push, or publish a PR only when that action is authorized; otherwise return the verified change and delivery order without those effects. |
| Arena via `architect`, `figure-it-out`, or `blast-radius` | Preserve independent candidates and cross-judging for large or contested designs and wide impact reviews. Use permitted native runners and a verified different-vendor judge, not Cursor's model slugs or cloud agents. If a required phase cannot run, disclose it; provisional local evidence is not a cross-judged result. A design or review does not authorize product edits, extra spend, or transfer of private inputs. |
| Perf issue and Hillclimb | Use the real authorized consumer, native delegation when permitted and an owned local decision log. Measuring does not authorize edits. Do not assume permission for paid runs, fixed external models, unattended continuation, commits or PR publication. Withhold the affected verdict when a required trace or gate cannot run. |
| Live and formal verification skills | Write only the authorized project verification files; a one-off check does not authorize creating or installing a skill. Use trusted, already available tools within authorized execution scope. Do not install a verifier, run against a shared or live target, fix the product, or publish a maintenance PR without separate authority for that action. Return a draft or mark coverage blocked when the proof cannot run. |
| `correct` and `no-prose` | Do not turn a single correction into a repository-wide audit or write persistent guidance without authorization. An explicit prevention request can justify a scoped fix with one real counterexample. Do not infer authority to run a blinded eval, spend, or transfer data from a prose cleanup; report the missing comparison instead of claiming evidence. |
| `make-bot-ui` | There is no assumed routine-provisioning tool or secret-card integration. An authorized owner provisions the routine and secret, and approves private reachability. The port does not install a tunnel, bind all interfaces, or send a live webhook by default. |

### Intentional compatibility removals

The four former unprefixed compatibility IDs were intentionally removed, not redirected. Use the canonical ID in `/skill:<id>` and `skill://<id>`:

| Removed ID | Canonical ID |
|---|---|
| `attack-the-premise` | `principle-attack-the-premise` |
| `make-operations-idempotent` | `principle-make-operations-idempotent` |
| `separate-before-serializing-shared-state` | `principle-separate-before-serializing-shared-state` |
| `subtract-before-you-add` | `principle-subtract-before-you-add` |

## Root cause and fix integrity

- [Debugging](../debugging/SKILL.md) draws on backward tracing in [Superpowers `systematic-debugging` at `22f0b46`](https://github.com/obra/superpowers/blob/22f0b463e7a5e579904dd6211a520321035526f7/skills/systematic-debugging/root-cause-tracing.md) and the causal-chain gate and ownership rethink in [Compound Engineering `ce-debug` at `fee9894`](https://github.com/EveryInc/compound-engineering-plugin/blob/fee989473c030702c76a8e3e9df69f06cf49fb85/skills/ce-debug/SKILL.md).
- [Programming tests](../programming/references/testing/README.md#check-for-example-only-fixes) draw on input/output relationships in [Predicate `robust-testing` at `4e533f0`](https://github.com/nrdxp/predicate/blob/4e533f0de62ef7dbcd1a2f0eb5dd8b669974c023/skills/robust-testing/SKILL.md) and distinguishing fixture behavior from live configuration in [dzhng `write-tests` at `c363ed3`](https://github.com/dzhng/skills/blob/c363ed386ec75756d6cbd0a3d0d9e8d4427f3a5a/skills/implement/write-tests/SKILL.md).
- [Review work](../review-work/SKILL.md#fix-integrity) draws on the diff-level weakened-check screen in [Addy Osmani's `constraint-driven-development` at `e997ac5`](https://github.com/addyosmani/agent-skills/blob/e997ac5b9a74eab332d5e9793bb38a38c8cfdd74/skills/constraint-driven-development/SKILL.md). These are rewrites of selected methods, not imports of upstream phases, test requirements, or quality-gate scripts.
