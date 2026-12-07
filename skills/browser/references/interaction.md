# Observe, target and recover

Use `help://eval/browser` for selectors, refs and syntax, not Playwright's locator API. Scope reads
to the control or changed region; cap printed rows/text and note material omissions. Keep ARIA diffs
with their baselines. Numeric IDs and ARIA refs are distinct, neither a CSS selector. Inside
`tab.run`, resolve a freshly observed ID with `await tab.id(observedId)` before acting; unlike the
outer proxy, the lookup is asynchronous. Pass `args` with a run function, not a code string.

## Escalate from a diagnosed miss

1. Target the observed control or a precise selector. Confirm role, name, visibility, enabled state
   and frame.
2. If blocked, inspect the reported cover/dialog. Use viewport pixels, the element box and
   `document.elementFromPoint` if unclear. Do not strip overlays or consent banners to bypass them.
3. For canvas controls with no semantic target, use current screenshot points after checking scale
   and viewport. Never guess points from an inaccessible or wrong screenshot.
4. For a challenge, distinguish supported input, visual interpretation and human login/consent.
   OMP has no CAPTCHA solver, OCR adapter or pinned-fingerprint launcher. Use
   [human handoff](human-handoff.md) when the user must act; don't install another engine as a retry.
5. For browser-level failure, inspect diagnostics, connection errors and process evidence. Report
   the missing entitlement, extension, access or authenticator rather than trying speculative scripts.

Change the hypothesis after two identical misses, within host recovery bounds. A refusal is final.

## Forms and postconditions

Verify downstream state after typing or selecting. If search/suggestions ignore Chromium `fill`,
it is not per-character/trusted key input even with the
[synthetic key pair](https://github.com/can1357/oh-my-pi/pull/19748); try typing or a suitable
non-submitting key. Judge-backed helpers do not grant consent; assert decisive or hidden state
directly. `pushState` does not prove a real navigation handler ran.

## Coordinates and device state

Follow live help for screenshot points and `css: true`. Full-page and element captures have
different origins; take a fresh viewport screenshot before viewport input. Re-observe after
scrolling or resizing; native window geometry is not page viewport emulation.

Apply the device before preparing the scenario because the change may reload the page. Do not
emulate on a borrowed tab whose state must be preserved. For desktop after mobile, use a separate
task-owned tab: a width-only change can retain device UA/touch, and neither `device: null` nor raw
Puppeteer viewport/UA changes reset OMP's stored preset. Separate names do not isolate parallel
WebKit color schemes; serialize those rows or use another authorized backend.

Check the screenshot result; change tracking can save nothing. Inspect the saved image when a
preview disagrees with current state. A page screenshot cannot prove browser chrome state.
For Chromium PDF options the native helper omits, see
[paged media](../../frontend/references/design/print-paged-media.md).

## Frames and shadow roots

Read the frame tree, select the observed owner and inspect its scoped state before input.
For nested frames, use the actual tree or Chromium's frame APIs inside `tab.run`.

There are no merged page-level `f1e3` refs. A main-frame snapshot does not prove cross-origin frame
coverage; report inaccessible/detached frames. Chromium can target supported open shadow roots,
not necessarily closed roots or roots on native backends. Check live limits for transformed frames.

On Chrome relay, another extension's inline frame (for example a password manager popup) can
block the debugger. OMP can empty and hide that frame in the driven tab, for the user as well, and
report the extension and frame in the current or a later call. If reported, tell the user what was
hidden. Its content is gone and no offered action there was taken; do not re-create the frame,
claim consent or claim that a credential/autofill choice was made. Re-observe before continuing
ordinary page work and hand off extension-dependent steps to the user if necessary.

## DOM work and scroll collection

Use [passive JSON and bounded pagination](network.md#infinite-scroll-and-pagination) for structured
lists. Read computed styles, layout or rendered data via `evaluate` when needed. Do not call an
internal API and claim the visible submit flow passed. Record scroll start/end and cursor.

## Files and extension UI

Use `uploadFile` only for the authorized file and observed file input; selecting a file is not proof
of server upload. [Start the download wait before export](network.md#subscribe-before-the-triggering-action)
and verify the completed file. Do not enumerate unrelated local files or downloads. Chrome may
change the site's multiple-downloads setting when waiting; confirm applicable authorization for the
setting change, and never override a dangerous-file block or choose a path that overwrites an
unrelated file.

A Chrome extension popup or browser chrome is not necessarily a normal inspectable page. Use
`browser.targets` only for targets the native API actually exposes; a missing popup target is a
capability gap. Native UI uses the Eval `computer` prelude under host authorization, with
fresh window state. Do not fabricate `chrome-extension://` URLs, force security settings or replace
an explicit user cancellation with another transport.

## Native windows and pickers

For HTML `<select>` or a page color/date picker, use the underlying page control and verify its
value and effects. A native print, save, sign-in, passkey or permission dialog is not a JavaScript
dialog. See live browser help for advertised native dialog support. If the report names a listed
window ID, use `computer.window(observedId)`; otherwise follow the reported inspection route and
`help://eval/computer`. A report or prompt is not authorization to accept it. If the required native
surface cannot be used, hand it back to the user.
