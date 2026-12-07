---
name: browser
description: "Default to OMP's native eval browser prelude for interactive pages: forms, clicks, JavaScript-rendered content, screenshots, web QA, frames and network evidence. Use read for static URLs and web_search for discovery. Includes source evidence for blocked or incomplete pages, archives and platform content."
disable-model-invocation: true
---

# Browser on OMP

Use `/web-browser` or `/skill:browser`; OMP's `/browser` still controls native browser mode.
Default to the native JavaScript/Python Eval `browser` prelude for page work unless the user
chooses another tool. Read `help://eval/browser` before the first operation: it owns the live
API, selectors, waits and backend limits. If the prelude is missing, report the capability gap
rather than installing a substitute. For native browser chrome or unsupported app surfaces use
Eval `computer` (`help://eval/computer`) under the host's routing and approval rules.

## Choose the connection from the required state

| Task requires | OMP path |
| --- | --- |
| Static text, official API or ordinary source URL | `read`; discover sources with `web_search` |
| Public interaction, rendering or headless QA | Named owned tab (`app: "own"`, or `"chromium"` if required); inspect the actual backend |
| Existing Chrome login or Tern page state | [Relay](references/lifecycle.md#user-chrome-through-the-relay) or [Tern](references/lifecycle.md#tern-and-cmux); use the exact attached/observed `target` when state is tab-bound |
| Existing CDP or Electron page | [Authorized CDP discovery and attachment](references/lifecycle.md#existing-cdp-pages) |
| Explicitly separate browser or Electron process | [Owned process and profile](references/lifecycle.md#managed-and-explicitly-spawned-browsers) |
| Blocked or incomplete content, archives, platform feeds or transcripts | [Source evidence](references/source-evidence.md) |

Default selection can reach a live account even in a child via configured CDP. Use the
user-attached tab for the task when provided. Omit `url` when borrowing a page unless navigation
is authorized; discovery is not consent. Never substitute an unrelated browser for authenticated
evidence or clone, export or clear live session state. See [human handoff](references/human-handoff.md)
for login, OTP, dialog decisions and shared-tab limits.

## Observe, act, verify

Use one short task-named tab. Take a fresh scoped observation, act on the actual control, then verify
the semantic postcondition with a bounded state wait and fresh evidence. Use
[interaction](references/interaction.md) for ambiguous targets, overlays, frames, pixels or forms.
If evidence depends on a response, navigation or download, [subscribe before the action](references/network.md#subscribe-before-the-triggering-action).
Do not script the page to make the interaction look successful. Diagnose failures from new evidence;
a refusal is final, not a reason to switch tools, engine or account.

## Delegated page work

A child does not inherit this skill, the lead's SUPER policy, Eval handles or authorization.
Brief it with `skill://browser`, the exact source or criterion, relevant references, permitted
actions, required Eval capability, authorized backend/account/target, tab ownership, evidence and
cleanup. Name the explicit relay/Tern route only if authorized. Include
`skill://browser/references/source-evidence.md` for blocked, incomplete, historical or platform
sources. Use distinct names and a single driver for shared state. Respect the child's verification
limits; unavailable capabilities remain gaps or lead-owned work, not permission to switch routes.
Return observed state and redacted artifact paths. Reading this skill does not activate SUPER.

## Evidence and cleanup

Use actual pixels alongside page state and any required response/server evidence. Set emulation
before preparing the scenario; record viewport, DPR, device/touch, theme, URL and scenario.
For diagnostic claims, [set baselines before the action](references/network.md#cursor-based-console-and-error-evidence).
Stop only task-owned captures and [release the exact task handle](references/lifecycle.md#reuse-and-cleanup)
even on failure, preserving requested deliverable tabs. Redact private evidence.

## References

| Need | Read |
| --- | --- |
| API and backend contract | `help://eval/browser` |
| Profile isolation, setup, remote connections and cleanup | [Lifecycle](references/lifecycle.md) |
| Targeting, overlays, frames, pixels and native dialogs | [Interaction](references/interaction.md) |
| Response and diagnostic evidence, pagination, interception and recordings | [Network](references/network.md) |
| Authorized reading of an already-unlocked 1Password tab | [1Password recipe](references/recipes/1password.md) |
| Provenance and unsupported upstream features | [Attribution](ATTRIBUTION.md) |
