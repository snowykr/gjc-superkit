# Browser capture on OMP

Use `read` for static URLs and the [native capture route](#native-or-unsupported-browser) for desktop and terminal surfaces.

## Native Eval browser prerequisite

For the native Eval browser route, the `browser` skill and Eval browser tools must be available in the current session. If OMP was started with an explicit `--skills` list, the caller must include `browser` alongside the calling skill (for example, `--skills visual-qa,browser` for standalone web QA). If `browser` is excluded, report `blocked_capability` for required rows that need this route. Do not change the user's skill selection or treat it as permission to use a different backend.

When the route is available, read `skill://browser` and `help://eval/browser` for current helpers and backend capabilities. Follow host routing, approvals and denial-final rules; the browser skill's explicit-tool exception still applies. Do not install a second runtime or automatically enable/install the optional relay.

Choose the route through [browser lifecycle](skill://browser/references/lifecycle.md) and record the actual backend and any fallback. Delegated public QA uses an owned connection, not a user session picked by default. Managed Chromium is project-shared, not a guaranteed clean profile. An authenticated row requires an authorized real-session relay/CDP route; never copy a live profile, extract cookies, erase user state or replace the required authenticated state. If the route is unavailable, that row is blocked even if the public page renders. Do not install or enable a backend to fill a capability gap.

## Applicable web matrix

The calling skill owns scope: use 390/1440/1920, light/dark, top/end and motion variants only when its acceptance matrix requires them. A small unrelated UI fix does not acquire a full matrix from this recipe. Each required page/state gets matching source and actual captures where a reference exists.

For each applicable row, set viewport and media on a capable backend before establishing the scenario. The generic starting points are mobile/touch at DPR 3 and desktop without touch at DPR 1; match the reference or criterion where it specifies otherwise. When a coordinated device preset is needed, use a separate task-owned tab from desktop or raw Chromium viewport/media work; stored emulation can override raw settings. Re-establish the scenario after an emulation reload. On WebKit, separate tabs do not isolate parallel theme rows; run conflicting themes separately. A mobile viewport/touch/DPR combination does not prove an iPhone UA, and Chromium emulation does not prove iPhone Safari behavior.

Wait for the real ready state, fonts and image decoding; record failed decodes. Read back CSS viewport, DPR, theme, reduced-motion state and touch rather than trusting requested settings. For iframe content capture and inspect the actual frame's semantic state and any needed computed styles; see [browser interaction](skill://browser/references/interaction.md).

Capture top and end as viewport screenshots; full-page images supplement them. Scroll the actual owner (document or observed nested container), wait for the real lazy-load/settled signal, read back its scroll position and capture the rendered end. Use state waits, not fixed sleeps or shell polling. Subscribe to animation/transition completion before triggering it. For required motion evidence capture rest, a driven midpoint and settled state, then reduced-motion and interruption variants. Inspect the actual animations (for web, `document.getAnimations()`); never substitute an arbitrary delayed still for motion proof.

Record URL/page/state, CSS viewport, screenshot pixel dimensions, DPR, theme, touch/mobile/UA settings, scroll owner/position, input/build digest, timestamp and artifact signature in the manifest. Inspect the actual saved PNG/JPEG with OMP's native `read`: verify extension/signature, dimensions, absence of browser chrome or blank compositor regions, and loading state. A preview alone is not enough. Keep raw DPR captures; never resize them to force a comparison pass. `image-diff` reports dimensions and pixels, not semantic correctness.

## Console, network and action evidence

For scoped Held, Failed, Switch and other state/flow cases, use [behaviour evidence](behaviour-evidence.md). Record the real control, observed request/effect and state before, during and after the action. Route changes and fixture responses must stay in an authorized test boundary; this reference does not authorize altering a borrowed session or its application state.

For manual holds in a task-owned Chromium `tab.run`, check
`request.isInterceptResolutionHandled()` immediately before each `continue`, `abort`
or `respond`, including after waiting for the release signal, and skip it if
the request is already handled. Use Puppeteer's
cooperative priority argument when coexisting with `tab.route`: for pass-through,
`request.continue({}, 5)` lets a matching OMP route win, as shown in the
[OMP v19.1.1 network test](https://github.com/can1357/oh-my-pi/blob/v19.1.1/packages/coding-agent/test/tools/browser-network.test.ts#L82-L115).
Do not use bare resolutions that bypass cooperative handling. Keep the request
under manual hold distinct from declarative route matches; scope and clean up the
hold within the run without removing unrelated routes.

Collect scenario-scoped console, error and relevant request evidence. Follow the [diagnostic cursor workflow](skill://browser/references/network.md#cursor-based-console-and-error-evidence): start before navigation or the action under test, retain starting/final cursors and eviction metadata when exposed, and report uncertain coverage rather than a clean-console PASS. Do not clear shared diagnostic history or invent missing cursors.

Use [network evidence](skill://browser/references/network.md#har-chromium-traces-and-step-records) for required HAR, wire bodies or Chromium traces, and [subscribe before triggering the response](skill://browser/references/network.md#subscribe-before-the-triggering-action). Record body truncation and keep the scenario/action journal separately. Page-readable data is not a captured HAR body. Store auth-bearing evidence privately. Missing log, wire-body, trace, emulation or frame capability blocks the affected requirement; a clean DOM snapshot cannot establish a clean console or screenshot.

## Native or unsupported browser

Follow the live `help://eval/computer` contract and keep one operator per shared window. Use fresh evidence from the exact window. A covered Windows Chromium capture is not current evidence, and AX refs reported from a minimized macOS window are inspection-only until the same window is restored and observed again. Record `win.bounds` and the actual screenshot dimensions.

If an in-scope device or emulator is not available as a host window, use authorized project device UI tooling to drive and capture its actual screen; report the required gap if that route is unavailable. Use supported app/PTY sizing controls or report a required geometry capability gap rather than inventing a window-frame setter. Window bounds are not web viewport emulation. Native chrome belongs in app/terminal proof; web evidence must be page-only, through browser screenshots or a validated content crop. Do not claim touch/DPR/theme emulation from native window geometry.

## Delivery and cleanup

Keep final HTML/evidence links and required relevant tabs for review. Stop captures and task-owned fixture servers even after a failure. Clear overrides you changed on borrowed tabs according to the lifecycle contract, preserving unrelated user settings; close only owned pages/processes after receipts. Never terminate the user's browser, close unknown tabs, alter browser permissions or clone a live profile. Missing connection, GUI permission, renderer, emulation or image access is a capability prerequisite, never PASS.

Source: OMO `42d5746e72bfcfb782db6b5182b70a3e9c55f1cc`, `packages/shared-skills/skills/visual-qa/references/browser-setup.md`; capture/state/media/auth lifecycle re-ported to native OMP rather than the upstream OmOWright engines.
