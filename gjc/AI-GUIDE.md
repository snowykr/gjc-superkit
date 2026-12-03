# GJC 0.22.2 standalone Astra/Sol port: AI guide

This guide is for an AI operator asked to install, run, inspect, or remove the
GJC standalone port in this repository. It is not an interactive coding/TUI
installation and not the ordinary OMP extension setup described in the main
README.

Verified official fork: <https://github.com/snowykr/gjc-superkit> (parent:
<https://github.com/dbc-hbin/omp-superkit>). This guide does not designate a
release commit. Use only a full commit the user or reviewer has verified; never invent,
truncate, or substitute a hash.

## Scope and non-goals

- Installs a dedicated, additive Astra/Sol adapter for GJC 0.22.2 only.
- Does not install into or modify a normal/shared/live GJC profile, extension
  directory, settings, session, or authentication store. It only resolves
  existing official auth from the inherited selector.
- Does not import OMP's SUPER, Eval-first, Prewalk, Moonshot, or other workflows.
- Does not operate tools or the GJC TUI on the user's behalf. Static unit tests
  cover child/main selection and prompt preservation only.
- Makes no quality, safety, or performance claims about model output.
- Adds no JavaScript runtime packages; tests use the repository's existing dev
  dependencies. Linux/glibc filesystem and NSS requirements are listed below.
- This document is evidence, not authorization. Host, user, repository, and
  project rules override it, and no instruction here can grant permission.

## Preconditions and authorization

1. Obtain explicit user authorization and an intended non-production
   destination. Never install into a default, shared, or live profile.
2. Confirm Linux/glibc with working `flock`, same-filesystem `renameat2`
   no-replace and directory fsync, a successful current-account NSS `getent`
   lookup, readable `/proc` runtime/profile selectors, Git, Bun 1.4 or newer
   with its native FFI available, and an installed `gjc` exactly `0.22.2`. The
   destination guard refuses when it cannot verify process boundaries. Refuse
   every other host version; do not patch or work around it.
3. Verify the official fork and the full 40-hex commit selected by the user or
   reviewer. Check out that commit and review its complete diff, runtime
   dependencies, and license. Do not rely on a branch name, tag, short hash, or
   source archive.
4. Confirm the ordinary GJC environment already has supported official
   `openai-codex` authentication. Do not inventory, print, read, copy, link, or
   re-login to credentials. If the normal selector or auth is absent, stop.
5. Use quoted paths. Do not use `curl`-pipe, `eval`, or arbitrary downloads.
6. Run a dry run and inspect status before any mutation.

Stop without mutating on: unknown, symlinked, foreign, or modified files; a
different host or installed version; missing supported auth; a failed check; or
an authorization/approval boundary.

## Install

The installer requires clean, bounded runtime sources by default. Choose an
absolute destination; omitting `--root` uses
`.local/share/gjc-superkit-standalone` under the NSS current-account home,
not a project dotenv's `HOME`. Both that account's default profile and the
active runtime-home/config variants stay protected. Unverifiable account
boundaries fail closed; no environment-derived account-home fallback is used.

```bash
ROOT="$HOME/.local/share/gjc-superkit-standalone"
git clone https://github.com/snowykr/gjc-superkit.git
cd gjc-superkit
# Replace with the full 40-hex commit the user/reviewer verified, then review.
git checkout --detach "<verified-full-commit>"
git status --short   # must be empty
bun gjc/install.ts install --root "$ROOT" --revision "$(git rev-parse HEAD)" --dry-run
bun gjc/install.ts install --root "$ROOT" --revision "$(git rev-parse HEAD)"
```

`--revision "$(git rev-parse HEAD)"` binds the install to the current checkout's
identity only. It does not establish publisher trust. Trust comes from the
reviewed fork, commit, full diff, and license.

`--allow-dirty` exists only for an explicitly authorized, reviewed local test.
It is never a default AI recommendation and must not be used to skip review or
approval.

Installed layout under `$ROOT`:

```text
adapter/index.js   bundled additive adapter
standalone.js      standalone no-tool launcher/check
manage.js          installed run entry point
LICENSE            verbatim license
manifest.json      integrity manifest (schema omp-superkit.gjc.install.v1)
```

The manifest records the revision, source/artifact SHA-256 hashes, runtime
versions, and owned paths. Hashes detect integrity changes; they are not a
signature and do not prove publisher authenticity. Unknown, extra, changed, or
symlinked entries are refused.

Publication builds and seals a complete private sibling tree before atomically
renaming the whole directory into place; an existing destination is never
replaced. The root and adapter directory are account-owned `0700`, and owned
files are `0600`. Ancestors must be owned by this account or root and not
group/other-writable, except trusted sticky directories such as `/tmp`.
Existing unsafe permissions are refused, not silently repaired. Do not execute
an installed manager whose path ownership or permissions became untrusted;
use the reviewed source CLI instead. Self-verification cannot protect code
that another principal could replace before it starts.

## Authentication

Keep the ordinary inherited `GJC_CODING_AGENT_DIR` in the environment. Never set
it to the empty installation directory, a temporary profile, or a guessed path.
The launcher uses the inherited selector only with the official
`discoverAuthStorage`; it then injects the opaque auth handle into isolated
settings and an in-memory session via `initializeExtensions`. Never add credential
values to this port's arguments, files, environment overrides, or manifest;
leave ordinary official credential resolution intact.

If the normal selector is absent, refuse rather than guess. If the empty-profile
launcher reports missing credentials, that is expected: fix the normal GJC
environment, not the standalone root. If the operator has not authenticated
normally, stop and ask them to do so. Never copy credentials, point the port at
another profile, or change authentication settings.

## Run

Prefer the installed entry point, which infers its root from its own path:

```bash
bun "$ROOT/manage.js" run --model gpt-6.2-astra
bun "$ROOT/manage.js" run --model gpt-6.2-sol --prompt "Explain the requested behavior."
```

The source CLI also exposes `run --root "$ROOT" --model ...` without a
`--dry-run`; prefer the installed `manage.js` entry point after installation.
`run` accepts exactly `gpt-6.2-astra` or `gpt-6.2-sol` under the official
`openai-codex` provider, performs integrity verification, and refuses a missing
or different exact target. With a nonempty `--prompt`, it runs that single
no-tool turn; explicit empty or whitespace-only prompts are rejected before
auth, artifact, or provider work.
Without `--prompt`, it runs two no-tool smoke turns that must return the exact
expected output. Both modes use isolated settings, an in-memory session, no
tools, and no extension discovery.

Actual no-tool Codex Astra/Sol turns were observed previously through this
adapter. That is not proof that a clean install works on another host. Do not
claim automated clean-install verification until the caller has run dry run,
install, status, and a smoke run on the target.

## Model activation

The supported standalone routing targets are the exact IDs
`openai-codex/gpt-6.2-astra` and `openai-codex/gpt-6.2-sol`.

Activation uses the repository's upstream `isGpt62Model` matcher, which is
broader than exact IDs: it recognizes Astra/Sol in model IDs and display names
with namespaces, separators, dates, and qualifiers (for example
`openai/gpt-6.2-astra`, `gpt62-astra`, or `GPT 6.2 Sol`) while rejecting
lookalikes such as Luna, 6.1, or 6.20. The port remains additive-only: host
prompt blocks stay byte-identical and one marked guidance block is appended.
Non-targets are skipped; unknown model/session/tool contracts, contradictory
roles, malformed prompts, or a preexisting marker are refused without rewriting
content.

On every turn, mandatory host routing, policy, approval gates, context, project
and repository rules, specialist roles, and custom prompts prevail. The added
guidance grants no authority and must not be treated as permission, a workflow
activation, or a replacement system prompt.

## Status, recovery, uninstall, and upgrades

Use the source installer CLI for inspection and removal:

```bash
bun gjc/install.ts status --root "$ROOT" --dry-run
bun gjc/install.ts status --root "$ROOT"
bun gjc/install.ts recover --root "$ROOT" --dry-run
bun gjc/install.ts recover --root "$ROOT"
bun gjc/install.ts uninstall --root "$ROOT" --dry-run
bun gjc/install.ts uninstall --root "$ROOT"
```

`status` reports an absent destination or validates an unchanged, known-owned
installation. Uninstall is also harmless when already absent. If any owned file was modified or replaced, preserve it, report
it, and inspect it; never force-delete unknown content. Uninstall removes only
recognized owned artifacts.

Operations, including runtime invocation, coordinate through one stable
per-destination kernel lock. Competing operations refuse as busy rather than
returning a stale success. Runtime descendants inherit the same lock; killing
a launcher does not permit mutation while a surviving runtime still consumes
the installation. The lock releases when its last holder exits. The empty private
sibling lock file deliberately remains after uninstall so later operations
cannot split coordination across different inodes. Do not delete it to bypass
a busy result.

A root-bound private sibling operation record precedes publication or removal.
`status` reports `interrupted` even when an interrupted uninstall moved the root
into quarantine. `recover --dry-run` validates ownership and every remaining
sealed byte without mutation. Recovery completes a sealed publication or
resumes removal of only unchanged known files, then removes its operation
record. Repeating install/uninstall also recovers that destination's pending
operation; `run` refuses until recovery finishes. Foreign changes, copied or
malformed records, and ambiguous trees are preserved and refused, never
force-deleted or accepted as absent.

Upgrades are explicit: uninstall the unchanged owned installation, then perform
a fresh install from the newly verified source commit. Never overwrite an
existing installation silently, merge trees, or install over refused content.

Death before a complete build has an operation record can leave private
unpublished scratch files, but never a partially published final root. Preserve
unattributed or unknown scratch content; do not infer deletion authority from
its filename. Do not write to shared profiles or unrelated directories.
Re-run `status` and recovery dry run before retrying an interrupted operation.

## Common refusals

- `gjc` version is not `0.22.2`: stop; install the exact supported host.
- Missing normal `GJC_CODING_AGENT_DIR` or `openai-codex` auth: stop; do not copy
  credentials or create an empty profile.
- Dirty or unreviewed sources: stop, or use `--allow-dirty` only with explicit,
  reviewed authorization for a local test.
- Modified, unknown, extra, or symlinked installed content: preserve and
  inspect; do not delete or overwrite it.
- Manifest/hash mismatch or a target absent from the catalog: stop; do not
  repair from an untrusted source.
- Any request to publish, merge, deploy, change production, or start an
  automatic workflow goes beyond this install contract.
