# Original pstack skills in Superkit

Source: [backnotprop/pstack at `c3fd895`](https://github.com/backnotprop/pstack/tree/c3fd8951cf011a176f0885005688110bc66e4f8d/skills). The linked names are the Superkit IDs used by `/skill:<id>` and `skill://<id>` while Superstack is active. Off means these skills are absent from the OMP command catalog and cannot be invoked or read through OMP's skill routes. When a name differs, its original pstack ID is shown after it. See [provenance](../ATTRIBUTION.md#standalone-pstack-catalog) and [authority and host differences](../ATTRIBUTION.md#authority-and-host-differences).

## Superkit entry points

The upstream `poteto-mode`, `poteto-help`, and `setup-pstack` are not separately shipped. Use [Superstack](../SKILL.md) as the workflow entry point, this catalog for help choosing a skill, and the native OMP model and agent controls for setup.

## Standalone ports of pstack playbooks

- [`refactor`](../../refactor/SKILL.md) — Refactoring
- [`skill-authoring`](../../skill-authoring/SKILL.md) — Authoring a skill
- [`trace-forensics`](../../trace-forensics/SKILL.md) — Trace forensics

## Workflow

- [`solve-open-ended-tasks`](../../solve-open-ended-tasks/SKILL.md) ← pstack `figure-it-out`
- [`arena`](../../arena/SKILL.md) — cross-judge and synthesize independent candidates, including for large or contested designs and wide impact reviews.
- [`run-parallel-work-batch`](../../run-parallel-work-batch/SKILL.md) ← pstack `swarm`
- [`cross-review-code-changes`](../../cross-review-code-changes/SKILL.md) ← pstack `interrogate`
- [`log-work-decisions`](../../log-work-decisions/SKILL.md) ← pstack `show-me-your-work`

## Explanation and writing

- [`explain-how-code-works`](../../explain-how-code-works/SKILL.md) ← pstack `how`
- [`explain-design-rationale`](../../explain-design-rationale/SKILL.md) ← pstack `why`
- [`teach-system-concepts`](../../teach-system-concepts/SKILL.md) ← pstack `teach`
- [`restate-user-intent`](../../restate-user-intent/SKILL.md) ← pstack `in-your-own-words`
- [`improve-task-prompt`](../../improve-task-prompt/SKILL.md) ← pstack `sharpen`
- [`reframe-with-domain-terms`](../../reframe-with-domain-terms/SKILL.md) ← pstack `reframe`
- [`explain-last-reply-simply`](../../explain-last-reply-simply/SKILL.md) ← pstack `bro`
- [`recap-current-session`](../../recap-current-session/SKILL.md) ← pstack `ketchup`
- [`recap-session-video`](../../recap-session-video/SKILL.md) ← pstack `ketchup-video`
- [`recall`](../../recall/SKILL.md) — reconstruct prior work and check what still holds.
- [`technical-writing`](../../technical-writing/SKILL.md)
- [`unslop`](../../unslop/SKILL.md) — remove AI patterns from prose without changing its meaning or intended tone.

## Design and implementation

- [`design-code-architecture`](../../design-code-architecture/SKILL.md) ← pstack `architect`
- [`build-bot-webhook-ui`](../../build-bot-webhook-ui/SKILL.md) ← pstack `make-bot-ui`
- [`typescript-best-practices`](../../typescript-best-practices/SKILL.md)
- [`test-first-bug-fix`](../../test-first-bug-fix/SKILL.md) ← pstack `tdd`
- [`remove-redundant-code-comments`](../../remove-redundant-code-comments/SKILL.md) ← pstack `no-comments`
- [`assess-change-impact`](../../assess-change-impact/SKILL.md) ← pstack `blast-radius`
- [`benchmark-checklist`](../../benchmark-checklist/SKILL.md) — vet a performance measurement, comparison, or hillclimb harness.

The original performance playbooks remain references, not new commands: [Perf issue](perf-issue.md) for one issue, [Hillclimb](hillclimb.md) for sustained metric improvement.

## Verification

- [`create-verification-skill`](../../create-verification-skill/SKILL.md)
- [`maintain-verification-skill`](../../maintain-verification-skill/SKILL.md)
- [`create-formal-verification-skill`](../../create-formal-verification-skill/SKILL.md)
- [`maintain-formal-verification-skill`](../../maintain-formal-verification-skill/SKILL.md)
- [`check-and-diagram-formal-models`](../../check-and-diagram-formal-models/SKILL.md) ← pstack `statechart`

## Skill and guidance maintenance

- [`create-personal-workflow-skill`](../../create-personal-workflow-skill/SKILL.md) ← pstack `automate-me`
- [`review-session-for-skill-improvements`](../../review-session-for-skill-improvements/SKILL.md) ← pstack `reflect`: proposed skill edits, not memory writes. Use Superkit's separate [`reflection`](../../reflection/SKILL.md) for explicit Mnemopi memory work.
- [`correct`](../../correct/SKILL.md) — prevent a recurring mistake with a check at its source.
- [`audit-agent-guidance`](../../audit-agent-guidance/SKILL.md) ← pstack `no-prose`

## Decision principles

Use the canonical IDs below. See [intentional compatibility removals](../ATTRIBUTION.md#intentional-compatibility-removals) for the four retired unprefixed IDs.

- [`principle-attack-the-premise`](../../principle-attack-the-premise/SKILL.md)
- [`principle-validate-system-boundaries`](../../principle-validate-system-boundaries/SKILL.md) ← pstack `principle-boundary-discipline`
- [`principle-build-rerunnable-tools`](../../principle-build-rerunnable-tools/SKILL.md) ← pstack `principle-build-the-lever`
- [`principle-enforce-recurring-rules`](../../principle-enforce-recurring-rules/SKILL.md) ← pstack `principle-encode-lessons-in-structure`
- [`principle-exhaust-the-design-space`](../../principle-exhaust-the-design-space/SKILL.md)
- [`principle-experience-first`](../../principle-experience-first/SKILL.md)
- [`principle-justify-measurements`](../../principle-justify-measurements/SKILL.md) ← pstack `principle-explain-the-number`
- [`principle-fix-root-causes`](../../principle-fix-root-causes/SKILL.md)
- [`principle-design-core-structure-first`](../../principle-design-core-structure-first/SKILL.md) ← pstack `principle-foundational-thinking`
- [`principle-guard-the-context-window`](../../principle-guard-the-context-window/SKILL.md)
- [`principle-prefer-smallest-complete-change`](../../principle-prefer-smallest-complete-change/SKILL.md) ← pstack `principle-laziness-protocol`
- [`principle-make-operations-idempotent`](../../principle-make-operations-idempotent/SKILL.md)
- [`principle-migrate-callers-then-delete-legacy-apis`](../../principle-migrate-callers-then-delete-legacy-apis/SKILL.md) — move callers and retire an unsupported internal API in one verified change.
- [`principle-minimize-reader-load`](../../principle-minimize-reader-load/SKILL.md)
- [`principle-model-the-domain`](../../principle-model-the-domain/SKILL.md)
- [`principle-use-reversible-defaults`](../../principle-use-reversible-defaults/SKILL.md) ← pstack `principle-never-block-on-the-human`
- [`principle-converge-on-verified-target`](../../principle-converge-on-verified-target/SKILL.md) ← pstack `principle-outcome-oriented-execution`
- [`principle-verify-at-real-consumer`](../../principle-verify-at-real-consumer/SKILL.md) ← pstack `principle-prove-it-works`
- [`principle-redesign-from-first-principles`](../../principle-redesign-from-first-principles/SKILL.md)
- [`principle-separate-before-serializing-shared-state`](../../principle-separate-before-serializing-shared-state/SKILL.md)
- [`principle-sequence-verifiable-units`](../../principle-sequence-verifiable-units/SKILL.md)
- [`principle-subtract-before-you-add`](../../principle-subtract-before-you-add/SKILL.md)
- [`principle-test-behavior-not-implementation`](../../principle-test-behavior-not-implementation/SKILL.md)
- [`principle-type-system-discipline`](../../principle-type-system-discipline/SKILL.md)
