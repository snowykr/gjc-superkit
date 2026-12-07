# gjc-superkit

English | [한국어](README.ko.md) | [简体中文](README.zh-CN.md)

Snowy's fork of [omp-superkit](https://github.com/dbc-hbin/omp-superkit), adding a [native Astra/Sol extension for GJC 0.22.3](gjc/AI-GUIDE.md). It loads in ordinary GJC coding sessions and composes the complete adapted model guidance with the host's unchanged prompt blocks; tools and sessions remain host-owned.

The original model-specific prompts, code mode and SUPER workflows for [Oh My Pi (OMP)](https://github.com/can1357/oh-my-pi) remain below. OMP retains control of tools, permissions and execution; its extension adapts working methods and adds planning, research and specialist skills.

## Getting started

With Git, Bun and OMP installed:

```bash
git clone --recurse-submodules https://github.com/snowykr/gjc-superkit.git
bun ./gjc-superkit/upstream/materialize-frontend-refs.mjs
omp -e ./gjc-superkit
```

In the interactive TUI, enter `/super <task>` or `super <task>` to activate SUPER. It starts an OMP-native goal if continuation isn't stopped and there is no existing goal to preserve. Existing goals, including paused or budget-limited ones, are preserved. RPC clients must create native goals separately.

Slash commands must start the input; mentions such as `Explain /super` do not activate them. Plain SUPER does not select a specialized command, and specialized commands do not start a separate plain native goal. Restart OMP after changing the installed extension.

With an active goal, an agent cannot pause it or wait on a question just because a step failed. A tool-free assessment by the session model requires an explicit user request for that action or evidence of an external blocker leaving no independent work. This uses model tokens, not a confirmation dialog. If work can continue, switching between `pause` and `ask` on the same evidence does not trigger another assessment. A new user instruction or a blocker cited from a new result can reopen it. When the user explicitly stops the whole goal, refusing an unnecessary question does not prevent `pause`. Direct operator goal controls and host interrupts are unchanged.

### Choose `/super` or `/superstack`

- Use `/super Fix the duplicate notification and verify the retry path` when you want SUPER's goal and continuation behavior without enabling Superstack's general workflow routing.
- Use `/superstack Why does a retry send two notifications? Don't edit anything.` when you want Superkit to choose how to investigate. It should explain the cause without editing. Follow with `Now fix it and verify that a retry sends only one notification.` to authorize the fix and its check without repeating `/superstack`.
- Use `/superstack Moonshot: cut cold start from 40 seconds to 4 on the same workload without losing functionality.` to [pursue an ambitious target](skills/moonshot/SKILL.md). The agent does the work, changes the approach when evidence warrants it, and stops when the target is proved or an actual limit is reached.
- For a compound task, try `Add the setting to the preferences screen, then check it at a narrow viewport.` in Superstack mode. It selects both implementation and visual verification; you don't need to name the skills.

Invoke `/skill:moonshot <task>` to use Moonshot Engineering without enabling Superstack. The main agent can also select it when you explicitly ask for one of its four modes: order-of-magnitude performance, radical code reduction without behavior loss, bug history to property tests, or proof or falsification of implicit invariants. A plan or audit does not authorize implementation. Neither route creates a native goal. `--omo-ulw-workflows-disabled` disables automatic selection.

`/superstack` by itself enables the mode without starting a task. Use `/superstack <task>`, bare `superstack <task>`, or OMP's `/skill:superstack <task>` to enable it and give it a task. The mode stays on for follow-ups on the current session branch, including after compaction or resuming that branch. New sessions and child workers don't inherit it. Use `/superstack off` with `off` as the only argument to disable it. This neither disables SUPER nor changes an existing goal or its paused state.

The [pstack-derived skills](skills/superstack/references/pstack-catalog.md), including `refactor`, `skill-authoring`, and `trace-forensics`, require Superstack. While it is off, OMP omits them from the command list and refuses their direct commands and skill reads. `/superstack`, SUPER, and independent skills such as `moonshot` are unaffected. This is an OMP access rule, not an OS filesystem sandbox.

For a single turn, use the magic keyword `superstack` inside your prompt, for example `super superstack orchestrate <task>` or `Fix this using superstack`. Superkit highlights it in the OMP terminal composer and honors `magicKeywords.enabled`. The keyword does not make Superstack persistent, change the built-in keywords or take over an explicitly selected workflow. Use backticks to mention it without activating it.

[Superstack](skills/superstack/SKILL.md) adds one command, not a family of subcommands. It doesn't set up external bots, scheduled routines, or tunnels, and enabling it doesn't authorize tool installs, commits, PRs, deployments, or spending.

### Moonshot Engineering worker

The [Moonshot skill](skills/moonshot/SKILL.md#delegate-a-bounded-slice) can assign a separate [`moonshot-task` agent](agents/moonshot-task.md) a bounded part of any mode. For example: `Have moonshot-task group the export bugs from the last six months into root-cause classes and propose executable properties. Do not edit the product.` The worker returns mode-specific evidence; the lead decides what to adopt and verifies the integrated result.

The agent defaults to OMP's **SLOW** role (`@slow`). **GPT‑6.2 Astra** is recommended when available: choose it for SLOW in `/model`'s Roles view, or use `--slow` with your provider's exact model selector for one run. No model or provider is hardcoded. `moonshot-task` is a native `task` agent, not a slash command.

## Workflows and skills

| Command | Purpose | Default OMP keyword |
| --- | --- | --- |
| `/super` | Activate SUPER for the session | — |
| `/superstack` | Select workflows for requests on the current session branch | — |
| `/super-plan` | Create a reviewed plan without implementation | `ultrathink` |
| `/super-run` | Execute and track a plan | `orchestrate` |
| `/super-loop` | Track goals, dependencies and evidence | `orchestrate` |
| `/super-graph` | Execute a persistent dependency graph | `workflowz` |
| `/super-research` | Research with sources and counterarguments | `workflowz` |

All commands in the table also work without the leading `/`. Skill IDs match these command names. Use the SUPER names in place of the removed ULW commands and skill aliases. CLI flags and saved session, goal and workflow data need no migration.

Use `/stop-continuation` to pause automatic SUPER continuation for the current session without deleting its plan or evidence. Use `/resume-continuation` to re-enable eligible work. These commands do not cancel running workers. In the TUI they can also pause the native goal created by this session's plain SUPER invocation and resume only the goal they paused; they do not take over an unrelated goal. If OMP reports the native goal is busy, automatic SUPER continuation is stopped but the goal has not been paused. To pause it too, run `/stop-continuation` again when idle. RPC clients control native goals separately through the goal API.

If a SUPER goal turn in the TUI returns with open TODOs while OMP waits for a background job, SUPER can offer one continuation per goal to do work that does not depend on that job. This requires OMP's guarded-message API and `interactive` in `goal.continuationModes`, and respects `/stop-continuation` and `--omo-ulw-continuation-disabled`. On OMP builds without that API, SUPER waits for native result delivery instead of starting an unguarded turn. Neither path restarts the job.

Commands with a default keyword add it unless one is already specified, respecting OMP's keyword settings and tool requirements. For RPC, use `prompt` with the appropriate `streamingBehavior`; separate `steer` and `follow_up` requests bypass keyword processing. Direct `/skill:` calls still use the installed skill IDs. For workflows that use a keyword, specify it explicitly when a direct skill call or initial CLI text bypasses the input hook.

Other entry points:

- **Code and review:** `/debugging`, `/programming`, `/review-work`, `/refactor`. For structural search and language-server operations, use the native `ast_grep`, `ast_edit` and `lsp` tools.
- **UI and evaluation:** `/frontend`, `/visual-qa`, `/visualize`, `/data-scientist`, `/eval-integrity`
- **Browser and desktop:** `/web-browser` uses OMP's native browser Eval API. Desktop work uses OMP's native `computer` prelude (`help://eval/computer`). OMP's `/browser` and `/computer` controls remain intact. For blocked sources, archives or platform content, see [source evidence](skills/browser/references/source-evidence.md).
- **Repository guidance:** Use OMP's `/init` to create a root `AGENTS.md`. When updating existing guidance, read and preserve user-authored rules. Add a nested `AGENTS.md` only where the subtree has distinct rules; don't repeat inherited guidance. Verify the commands and paths you document.
- **Sessions and memory:** `/reflection`
- **pstack work skills:** `/superstack` routes to the individual work skills and principles in the [pstack catalog](skills/superstack/references/pstack-catalog.md). It remains the mode entry point.

Bundled skills are not advertised in the startup prompt. Use an admitted skill’s existing command, `/skill:<id>`, or an on-demand `skill://<id>` read. Turn on `/superstack` first for skills in the [pstack-derived catalog](skills/superstack/references/pstack-catalog.md). This does not change the visibility of skills installed separately. See [skills/](skills/) for individual instructions. OMP session history and recaps use native Eval `archive` (`help://eval/archive`).

## Prompts and code mode

Superkit ships its own model profiles and applies them independently to main and supported child sessions. Specialist roles, project instructions, permissions and completion protocols remain intact. Custom templates and unsupported models retain native behavior. Explicit investigation and planning-only requests temporarily suppress prewalk; implementation requests restore only overrides owned by this extension.

Models with `gemini` anywhere in their display name, model ID name segment, or logical model ID name segment use the shared [`gemini-4-argon` preset](prompts/models/gemini.js), regardless of letter case. A provider or gateway name alone does not select the preset. The preset adapts Senpi's Argon prompt and OMO's Gemini workflow guidance to Superkit, without changing the selected model.

When a request offers Eval, Superkit recommends it for ordinary bridge calls, even for one call and even when the same tool is listed directly. Requests without Eval keep their native routes. Google-format requests use the tools offered on that request. The ACP-based Antigravity CLI owns its tool transport, so Superkit adds conditional Eval guidance to the session prompt rather than rewriting its tool declarations. Superkit does not hide tools, duplicate schemas, or grant permissions.

- Use JavaScript by default. Use Python for Python libraries, APIs or existing kernel state, or when JS is unavailable. Call tools with `await tool["name"](args)` and use `tool.bash` to look up mounted command help.
- Launch ordinary asynchronous workers through `tool.task` using its live schema. Use direct `task` for blocking workers to preserve usage accounting, and on Windows to pass Python kernel-defined tools after the cell finishes. Keep Prewalk's handoff, approvals, waits, session control and attachments on their native routes. Run mounted `propose`, `resolve` and `reject` through outer `bash`, never Eval.
- Independent reads, searches and lookups can run in parallel; mutations, approvals, waits and dependent calls remain sequential.

**Code mode is model-facing guidance, not a sandbox or an execution security boundary.**

Repository layout: [extension entry](index.ts), [request and model guidance](src/request/), and [SUPER workflows](src/workflows/). OMP resources live in `prompts/`, `skills/`, and `agents/`; `upstream/` holds pinned frontend sources and their materializer. Bun tests live in [`tests/unit/`](tests/unit/); `tests/*-host-check.ts` exercise OMP itself.

## GJC 0.22.3 native extension

Separate from the OMP workflows above, [`gjc/`](gjc/) automatically selects the adapted Astra/Sol source prompt on each ordinary GJC turn. Install once through GJC's supported user-global extension discovery, then use `gjc` normally. There is no separate launcher, no second GJC installation, and no special prompt flag. Host/project/custom rules and actual coding tools are preserved. The model guidance is appended, not a claim to replace GJC's mandatory prompt. See the [GJC AI guide](gjc/AI-GUIDE.md) for reviewed installation, removal, provenance, exact adaptations and verification limits.

This fork merges the complete upstream history through [`710f1d6726d1199f727734cc3db67fff3d6b06e0`](https://github.com/dbc-hbin/omp-superkit/commit/710f1d6726d1199f727734cc3db67fff3d6b06e0) (upstream v0.3.3 plus stock-host tests). It retains the updated model routing, compacted skill catalog and guarded continuation changes. Native GJC still loads only `gjc/index.ts`: OMP's startup release checker, SUPER permissions and skill activation are not installed or activated in GJC. Astra/Sol's complete source body is unchanged at this pin; its relocated type-source dependency, attribution, package closure and native CI are updated together. No installed host is modified by synchronization.

## Google AI Ultra exclusion

This fork does not ship the OMP Google AI Ultra runtime provider or its standalone extension. Upstream's source identifies that OAuth integration as approved by Google for pi only; separate authorization for gjc-superkit has not been established. This is an unresolved authorization question, not a finding that the integration is banned, rejected by Google, or compromised. The complete upstream history remains in the fork's Git history, other OMP features are unchanged, and native GJC behavior is unchanged: GJC still loads only `gjc/index.ts`.

## Updates and tests

Development checks require Bun 1.4.4 or newer (matching upstream CI), Node 24 and Go. Bun 1.4.0 misclassifies a read-only multi-statement SQLite initialization error in the pinned OMP auth-storage dependency; use the supported runtime rather than changing a credential schema or weakening OAuth tests. This is a test/development requirement, not a change to the supported GJC 0.22.3 release.

When the main interactive OMP TUI starts, Superkit checks this fork's [GitHub Releases](https://github.com/snowykr/gjc-superkit/releases) in the background. It compares the latest stable release with the installed Superkit version and shows a link if the release is newer. The check is cached for the UTC day. It doesn't run Git, prompt you, install anything, or update itself. Start OMP with `--offline` or set `startup.checkUpdate` to `false` to disable both the check and the notice. This check never runs through the native GJC entry point; an absent fork release produces no notice.

After pulling an update, regenerate frontend references from the pinned submodules:

```bash
git submodule update --init --recursive
bun upstream/materialize-frontend-refs.mjs
```

A GitHub source archive omits submodules and generated references. For deployment without Git, copy the complete materialized `skills/` tree. Initialization and upstream updates need network access; reference generation is local.

Edit model templates directly in [prompts/models/](prompts/models/), including the [GPT‑6.2 Astra/Sol template](prompts/models/gpt-6.2.ts). [Model routing](prompts/models/model-routing.js) handles aliases, and [presets.ts](src/request/presets.ts) combines the templates with active OMP tool and session guidance. Presets are no longer fetched or generated from OMO or Senpi.

```bash
bun run check
bun run test:host
```

`test:host` resolves the latest stable OMP release on each run, verifies the official binary's SHA-256, and runs it with isolated state and a scripted local provider without changing the installed OMP. Run one check with `bun run test:host tests/super-host-check.ts --superstack-only`. On macOS, `bun run test:host:release` checks startup updates with the same stock-release selection and blocks the OMP process's network access. These checks verify integration and transport, not external model obedience.

To test guarded recovery, apply [`upstream/omp-19.4.5-guarded-message.patch`](upstream/omp-19.4.5-guarded-message.patch) to a separate OMP checkout at `v19.4.5` (`0c829830874b67f7e2a7759126e42890ca4d44c3`). Run `bun install --frozen-lockfile` there and use a matching 19.4.5 native addon (`bun run build:native` builds it from source). Point the test at a launcher that runs `bun /absolute/path/to/omp/packages/coding-agent/src/cli.ts "$@"`; leave the installed OMP unchanged. The guard runs after the TUI context and native pre-model hooks, not after provider-specific payload hooks.

```bash
OMO_SUPER_GOAL_OMP=/absolute/path/to/launcher bun run test:host:guarded-goal
```

## Attribution

The original preset source is credited in the [catalog](prompts/models/catalog.js) and its [MIT license](prompts/models/LICENSE). Skill sources and licenses are recorded in their attribution files, including [Superstack's attribution](skills/superstack/ATTRIBUTION.md).
