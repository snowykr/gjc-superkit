# GJC native Astra/Sol extension

Canonical fork: <https://github.com/snowykr/gjc-superkit>, preserving the history
of <https://github.com/dbc-hbin/omp-superkit>. This is an extension for an
**existing official GJC installation**, not another GJC distribution.
It does not install OMP's SUPER, Prewalk, code mode, skills, workflow catalog,
release checker, or provider workflows into GJC, and it adds no GJC network,
authentication, or credential authority. The original OMP entry point remains
separate and unchanged; GJC 0.22.3 loads only the native `gjc.extensions` route.

## What changes

After one explicit installation, start `gjc` normally and select Astra or Sol
through GJC's normal model selection. Every `before_agent_start` hook reads the
live model, genuine session metadata and active tools. Target turns receive the
complete adapted Astra/Sol source guidance; other models retain the host prompt.
No special launch command, `--prompt`, SDK session or no-tool smoke launcher is
needed. GJC still owns coding tools, tool schemas, permissions, authentication,
settings, context, sessions, TUI, project/custom instructions and child lifecycle.

Composition is explicit: the released hook can replace the turn's `string[]`,
but has no typed model-guidance slot. We return **all incoming blocks unchanged,
followed by one adapted model-guidance block**. We do not remove GJC's own model
guidance, guess sections from sentinel text, patch binaries or claim full host
prompt replacement. Host routing, safety, approvals, repository/project rules,
specialist contracts and custom instructions take precedence. The extension
grants no authority and activates no workflow.

The released `buildSystemPrompt` has no model/provider/ID/name input or Astra/Sol
branch. Its default template is generic host policy plus project material and
plugin appendices, not a second Astra/Sol model profile. Keeping that mandatory
baseline is intentional, not duplicate model-guidance replacement by guesswork.
An isolated custom-binary method is therefore unnecessary on the verified
default release. Separately installed third-party model-guidance extensions are
outside this default-release comparison; review their composition before loading
both. User custom instructions remain intact and take precedence.

The upstream matcher recognizes Astra/Sol through model IDs or display names,
including qualified names such as `openai-codex/gpt-6.2-astra`, `gpt62-astra` and
`GPT 6.2 Sol`; lookalikes such as 6.20, Luna, astral and solar are not targets.
Model switches are evaluated afresh each turn. GJC rebuilds the baseline before
the hook, so neither repeated target turns nor switching away retain a prior
addition. Main/sub roles come only from `ctx.sessionMetadata`, not prompt text.
Unknown or contradictory contracts leave the host prompt alone with a bounded
warning. Activation requires the native event-registration API, not an exact GJC version.
Each turn validates the prompt blocks, session role and live tool view before
adding guidance. `gjc update` therefore does not require updating a version
allowlist. Future breaking API changes can still prevent loading or leave a turn
unchanged; accepting a version is not proof of compatibility with every release.

## Install once into ordinary user-global extension discovery

Installing executable extensions requires explicit authorization. This guide
is not that authorization. Review a complete verified commit and license first;
do not substitute a moving branch, short hash or unverified example revision.
No live installation is performed by this implementation's tests.

1. Check `gjc --version`. No release-number gate or downgrade is required.
   The pinned CI fixture verifies 0.22.3; use the isolated local-binary check below
   to verify the installed host after an update.
2. Clone the canonical fork into a **new private staging directory outside any
   extension discovery directory**, check out the full verified commit, inspect
   the complete diff and `git status --short`. Preserve any existing files.
3. Identify the existing installation's selected user agent directory. Its
   default is `~/.gjc/agent`; a configured profile can differ. Do not guess a
   different profile, inspect credentials or change authentication/settings.
4. Move that reviewed checkout into a new, absent
   `<selected-user-agent-dir>/extensions/gjc-superkit/`. Do not merge into an
   existing checkout, follow an untrusted redirected directory or overwrite user
   files. Keep the checkout and ancestors owned by the intended account and not
   writable by other principals. Existing sessions must be restarted to load the
   new extension; do not hot-reload code into active sessions. No dependency install
   or build is needed by the extension; GJC loads its TypeScript natively.
5. Start ordinary `gjc` in the intended workspace and select Astra/Sol normally.
   Restart existing sessions after installing or updating extension code.

For example, the **review stage only** is:

```bash
git clone https://github.com/snowykr/gjc-superkit.git /absolute/new/private/staging/gjc-superkit
git -C /absolute/new/private/staging/gjc-superkit checkout --detach "<verified-full-40-hex-commit>"
git -C /absolute/new/private/staging/gjc-superkit status --short
```

The repository's `package.json` declares `gjc.extensions: ["./gjc/index.ts"]`.
GJC 0.22.3's native user discovery resolves this field instead of the repository's
OMP `index.ts`; the independent `omp.extensions` field is retained for OMP.
Keep the complete reviewed checkout/package. The released loader mirrors static
imports before TypeScript erasure, including the original prompt's type-only
`PresetOptions` import at `src/request/presets.ts`: that relocated file and its
`prompts/models` source closure must remain at their checkout paths. Those
source files do not activate another model profile, an OMP release checker,
provider workflow, network transport, or authentication path. A hand-pruned
copy of just `gjc/index.ts` is not this package.
Do not load both the package and its entry file separately. Project-local native
extension modules are deliberately filtered by this release: placing the repo in
`<project>/.gjc/extensions` is **not** an equivalent automatic installation.
Neither the removed `-e` CLI flag nor a constrained `gajae-plugin.json` bundle
(which has no extension-module surface) is this installation mechanism.

Extensions execute trusted code inside GJC. Native loose discovery does not
provide a package hash registry or sandbox. Reviewing and protecting the
checkout is the integrity boundary; do not claim the removed standalone
installer's atomic journal/locking/sealed-tree guarantees still exist.

## Uninstall and update

Stop affected sessions, verify the exact installed checkout and preserve its
local changes. Move **only that checkout** outside the selected profile's
`extensions` directory into a new archive destination. Restart GJC: no extension
will be discovered there, and normal host prompts apply to all models. No auth,
settings, session or project data is removed. Do not recursively delete a profile
or automatically clean unknown/modified content.

For an update, review a new verified checkout outside discovery, archive the old
one and install the new checkout explicitly. There is no automatic pull,
overwrite, recovery command or legacy standalone launcher. Old standalone
artifacts are not touched or migrated by this extension.

## Source fidelity, adaptations and omissions

The reviewed source pin is `710f1d6726d1199f727734cc3db67fff3d6b06e0` in the
preserved upstream history. Its `prompts/models/gpt-6.2.ts` body is unchanged
from `81fbf9dc3356390b7efdc4bb113deec710ddf9dd`; that reviewed revision moved
only the type-only `PresetOptions` import to `../../src/request/presets`, and
`shared-prompt.js` plus `execution-tooling.js` are unchanged. `gjc/behavior.ts`
uses the actual
[`gpt62Body`](../prompts/models/gpt-6.2.ts), including its imported specialist and
verification text from `shared-prompt.js`, rather than maintaining a shortened
parallel prompt. The verbatim MIT notice remains in [`LICENSE`](LICENSE) and
[`prompts/models/LICENSE`](../prompts/models/LICENSE).

The concrete [adaptation and omission inventory](prompt-adaptations.json) is
maintained alongside the implementation.
Model-specific request interpretation, end-to-end implementation, root-cause
analysis, caller contracts, tests, failure recovery, compaction, visual checks,
truthful evidence and final reporting remain source-derived. Host-specific
routing/communication, tool naming and specialist completion follow actual GJC
contracts. App-only wording is not selected without genuine surface metadata.
OMP's surrounding transport/workflow scaffolding is not imported as a foreign
execution engine, including its release checker and provider request workflows;
this extension opens no new network, authentication, or credential authority.
See the inventory and source for each exact adaptation and omission; none is a
new tool, role, permission or workflow.

## Verification

Use Bun 1.4.4 or newer for repository development checks, matching the upstream
and native CI jobs. This does not replace or upgrade an existing GJC binary.

```bash
bun install --ignore-scripts
bun run test:gjc
bun run typecheck
bun gjc/prepare-host.ts
bun run test:gjc:host
```

To verify the existing local host without downloading, replacing or downgrading it:

```bash
bun gjc/host-check.ts --binary /absolute/path/to/gjc
```

This explicit opt-in accepts an owned, non-symlink executable and records its
SHA-256, size and actual version. It uses the same isolated profiles and loopback
scenarios, not the live user profile or provider credentials. Unlike the default
pinned fixture, it does not authenticate the binary against a published release
digest: the supplied executable is trusted by the operator. Run it again after
host updates when compatibility evidence is needed.

The local-binary harness has also passed on official GJC 0.22.4, darwin-arm64:
ordinary Astra/Sol tool turns, non-target preservation, a genuine task child,
and ACP live switching all passed with complete additive guidance and unchanged
host blocks. This is process-level integration evidence, not an interactive TUI
or external-model quality claim.

The last two default commands above obtain and run an **isolated test fixture** of the official
Linux x64 0.22.3 release inside ignored `.gjc-native-fixture/`; they do not install,
replace or launch the user's active GJC. The fixture copies the relocated
`src/request/presets.ts` and its `prompts/models` closure at identical nested
paths, while the root OMP entry stays poisoned and every authenticated or
network-capable OMP workflow stays unloaded. The binary is pinned by SHA-256 before
execution. Scratch profiles/workspaces and a deterministic loopback provider are
new and isolated; no provider credentials or paid inference are used. Unit
coverage is separate from real process/loader/provider-wire/tool execution
assertions. The fixture emits assertion summaries, never raw system prompts,
credentials, headers or private configuration. A local scripted response proves
integration, not model obedience or quality.

The real-process scenarios exercise ordinary `--print` autoload with actual
`write` → tool result → `read` → tool result → final model response for both
Astra and Sol. A real `task` executor child returns its typed result through
GJC's required `yield` completion tool and the parent's `subagent` await. The
supported `--mode acp` process exercises four prompts in one live session:
Astra → non-target → Sol → Sol, with guidance counts **1, 0, 1, 1**. Ordered hooks
and provider requests verify unchanged host/project/custom blocks, unchanged tool
contracts, and complete source-derived guidance rather than just a marker.
Scratch workspaces have a nested Git root to fence project discovery from the
real checkout. ACP uses native default tools and user-global fixture `AGENTS.md`
instructions: that release rejects `--tools`, optional service flags and
`--append-system-prompt` under ACP. Print separately verifies the append flag.
Retired `--mode rpc` is not used or claimed as tested.

Interactive TUI rendering/keyboard behavior is not implied by CLI/SDK results.
Consult the verification receipt for the exact normal CLI loading path, genuine
child coverage, model switching, tool execution and any remaining limits.

## Released host references

Official GJC tag `v0.22.3` resolves to
`5389a2dd3af9391b597198d0b7b775888cb4958b`:

- [Public extension event/context/API types](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/packages/coding-agent/src/extensibility/extensions/types.ts)
- [Extension loader and package entry resolution](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/packages/coding-agent/src/extensibility/extensions/loader.ts)
- [Native package discovery helpers](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/packages/coding-agent/src/discovery/helpers.ts#L1217-L1335)
- [Native user discovery](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/packages/coding-agent/src/discovery/builtin.ts)
- [Released prompt builder](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/packages/coding-agent/src/system-prompt.ts)
- [Customization authority](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/docs/customization.md)
- [Constrained plugin bundle distinction](https://github.com/Yeachan-Heo/gajae-code/blob/v0.22.3/docs/gjc-plugins.md)
- [Official release](https://github.com/Yeachan-Heo/gajae-code/releases/tag/v0.22.3)
