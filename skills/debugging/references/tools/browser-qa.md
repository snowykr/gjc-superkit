# Browser QA - native Eval browser

Use [Browser](../../../browser/SKILL.md) for the real rendered surface. A static request cannot reproduce browser storage, service workers, client scripts or responsive layout.

## Choose the state the bug requires

Use the [browser lifecycle](../../../browser/references/lifecycle.md) to match the failing account, profile and backend without altering shared session state. A public repro cannot settle an authenticated failure. Use a headed browser for headed-only failures; headless evidence cannot prove permission or window behavior.

## Reproduce and subscribe before clicking

Pick the smallest observation that distinguishes the hypotheses: the response that belongs to the action, the persisted value, or the specific error or UI state. Follow the [response-before-action recipe](../../../browser/references/network.md#subscribe-before-the-triggering-action) and start any necessary [console capture](../../../browser/references/network.md#cursor-based-console-and-error-evidence) or [HAR/trace](../../../browser/references/network.md#har-chromium-traces-and-step-records) before the trigger. Do not mock the real failure; a deliberately injected failure is a separate test.

Record the exact input, expected and observed semantic result, runtime/backend and evidence paths. A screenshot or HTTP 200 alone does not prove submission. Use the same scenario for before/after verification.

## Viewports, frames and modes

Use the [applicable capture matrix](../../../visual-qa/references/browser-setup.md#applicable-web-matrix) for affected layout states. For frame-local failures, collect the semantic state and computed style of the actual frame; follow [frame targeting](../../../browser/references/interaction.md#frames-and-shadow-roots).

Source: OMO `42d5746e72bfcfb782db6b5182b70a3e9c55f1cc`, `packages/shared-skills/skills/debugging/references/tools/browser-qa.md`. Re-ports the flight evidence, response-before-click, authenticated reproduction and device/headed guidance to OMP's native Eval browser; no OmOWright runtime or BrowserSkill installer is imported.
