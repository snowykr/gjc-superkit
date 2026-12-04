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
- Use `/superstack Moonshot: cut cold start from 40 seconds to 4 on the same workload without losing functionality.` to [pursue an ambitious target](skills/superstack/references/moonshot.md). Superstack does the work, changes the approach when evidence warrants it, and stops when the target is proved or an actual limit is reached.
- For a compound task, try `Add the setting to the preferences screen, then check it at a narrow viewport.` in Superstack mode. It selects both implementation and visual verification; you don't need to name the skills.

Moonshot can also be selected without `/superstack` when you ask the main agent to deliver a step-change improvement with an observable target and leave the approach open. Asking for advice, a plan, or an ordinary fix does not trigger it. This selects a method for the task, not a session mode or a native goal. `--omo-ulw-workflows-disabled` disables automatic selection.

`/superstack` by itself enables the mode without starting a task. Use `/superstack <task>`, bare `superstack <task>`, or OMP's `/skill:superstack <task>` to enable it and give it a task. The mode stays on for follow-ups on the current session branch, including after compaction or resuming that branch. New sessions and child workers don't inherit it. Use `/superstack off` with `off` as the only argument to disable it. This neither disables SUPER nor changes an existing goal or its paused state.

For a single turn, use bare `superstack` inside your prompt, for example `super superstack orchestrate <task>` or `Fix this using superstack`. This extension keyword respects OMP's `magicKeywords.enabled` setting. It does not make Superstack persistent, change the native keywords or take over an explicitly selected workflow. Use backticks to mention the keyword without activating it.

[Superstack](skills/superstack/SKILL.md) adds one command, not a family of subcommands. It doesn't set up external bots, scheduled routines, or tunnels, and enabling it doesn't authorize tool installs, commits, PRs, deployments, or spending.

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

Commands with a default keyword add it unless one is already specified, respecting OMP's keyword settings and tool requirements. For RPC, use `prompt` with the appropriate `streamingBehavior`; separate `steer` and `follow_up` requests bypass keyword processing. Direct `/skill:` calls still use the installed skill IDs. For workflows that use a keyword, specify it explicitly when a direct skill call or initial CLI text bypasses the input hook.

Other entry points:

- **Code and review:** `/debugging`, `/programming`, `/review-work`, `/ast-grep`, `/lsp-setup`, `/refactor`
- **UI and evaluation:** `/frontend`, `/visual-qa`, `/visualize`, `/data-scientist`, `/eval-integrity`
- **Browser and desktop:** `/web-browser`, `/ultimate-browsing`, `/computer-use` use OMP's native Eval APIs and permissions; OMP's `/browser` and `/computer` controls remain intact.
- **Sessions and memory:** `/coding-agent-sessions`, `/init-deep`, `/reflection`, `/memory-advisor`

See [skills/](skills/) for individual instructions. Cross-product session discovery requires Python 3.11+; OMP session history and recaps use native Eval `archive`.

## Prompts and code mode

Superkit ships its own model profiles and applies them independently to main and supported child sessions. Specialist roles, project instructions, permissions and completion protocols remain intact. Custom templates and unsupported models retain native behavior. Explicit investigation and planning-only requests temporarily suppress prewalk; implementation requests restore only overrides owned by this extension.

Models with `gemini` anywhere in their display name, model ID name segment, or logical model ID name segment use the shared [`gemini-4-argon` preset](prompts/models/gemini.js), regardless of letter case. A provider or gateway name alone does not select the preset. The preset adapts Senpi's Argon prompt and OMO's Gemini workflow guidance to Superkit, without changing the selected model.

When a request offers Eval, Superkit recommends it for ordinary bridge calls, even for one call and even when the same tool is listed directly. Requests without Eval keep their native routes. Google-format requests use the tools offered on that request. The ACP-based Antigravity CLI owns its tool transport, so Superkit adds conditional Eval guidance to the session prompt rather than rewriting its tool declarations. Superkit does not hide tools, duplicate schemas, or grant permissions.

- Use JavaScript by default. Use Python for Python libraries, APIs or existing kernel state, or when JS is unavailable. Call tools with `await tool["name"](args)` and use `tool.bash` to look up mounted command help.
- Launch ordinary asynchronous workers through `tool.task` using its live schema. Use direct `task` for blocking workers to preserve usage accounting, and on Windows to pass Python kernel-defined tools after the cell finishes. Keep Prewalk's handoff, approvals, waits, session control and attachments on their native routes. Run mounted `propose`, `resolve` and `reject` through outer `bash`, never Eval.
- Independent reads, searches and lookups can run in parallel; mutations, approvals, waits and dependent calls remain sequential.

**Code mode is model-facing guidance, not a sandbox or an execution security boundary.**

Implementation: [model adaptation](presets.ts), [code mode](code-mode.ts), [session integration](index.ts), [native guidance](host-guidance.ts).

## GJC 0.22.3 native extension

Separate from the OMP workflows above, [`gjc/`](gjc/) automatically selects the adapted Astra/Sol source prompt on each ordinary GJC turn. Install once through GJC's supported user-global extension discovery, then use `gjc` normally. There is no separate launcher, no second GJC installation, and no special prompt flag. Host/project/custom rules and actual coding tools are preserved. The model guidance is appended, not a claim to replace GJC's mandatory prompt. See the [GJC AI guide](gjc/AI-GUIDE.md) for reviewed installation, removal, provenance, exact adaptations and verification limits.

## Updates and tests

After pulling an update, regenerate frontend references from the pinned submodules:

```bash
git submodule update --init --recursive
bun upstream/materialize-frontend-refs.mjs
```

A GitHub source archive omits submodules and generated references. For deployment without Git, copy the complete materialized `skills/` tree. Initialization and upstream updates need network access; reference generation is local.

Edit model templates directly in [prompts/models/](prompts/models/), including the [GPT‑6.2 Astra/Sol template](prompts/models/gpt-6.2.ts). [Model routing](prompts/models/model-routing.js) handles aliases, and [presets.ts](presets.ts) combines the templates with active OMP tool and session guidance. Presets are no longer fetched or generated from OMO or Senpi.

```bash
bun test
bun run typecheck
bun run test:host
```

Host checks use the installed OMP with isolated state and a scripted local provider. They verify integration and transport, not external model obedience.

## Attribution

The original preset source is credited in the [catalog](prompts/models/catalog.js) and its [MIT license](prompts/models/LICENSE). Skill sources and licenses are recorded in their attribution files, including [Superstack's attribution](skills/superstack/ATTRIBUTION.md).
