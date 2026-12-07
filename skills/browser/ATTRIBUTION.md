# Source and coverage

This is an OMP-native rewrite of the browser workflow documentation in
[OMO at 42d5746e72bfcfb782db6b5182b70a3e9c55f1cc](https://github.com/code-yeongyu/oh-my-openagent/tree/42d5746e72bfcfb782db6b5182b70a3e9c55f1cc/packages/shared-skills/skills/browser),
initially checked against OMP 18.18.6 and refreshed against the pinned native OMP contracts
below. The live `help://eval/browser` contract remains authoritative.
It ports instructions, not the OmOWright or BrowserSkill runtime. No library, browser binary,
extension payload or loader is bundled.

MODIFIED COPY: workflow text and examples are rewritten for native OMP. The source repository's
Sustainable Use License terms are preserved in [LICENSE.md](LICENSE.md); notices for systems named
by the original documentation do not replace the license for that documentation.

| Upstream source | Native destination and treatment |
| --- | --- |
| `SKILL.md` | `SKILL.md`: state-based connection choice, fresh observe/action/verification, actual lifecycle and authorization |
| `references/commands.md` | Native `help://eval/browser` owns the API and backend contract; local references keep only workflow guidance and operational caveats |
| `references/install.md` | `references/lifecycle.md`: optional native relay installation, explicit approval, no hidden profile/security mutations |
| `references/remote.md` | `references/lifecycle.md`: actual configured CDP/relay transports and secure remote prerequisites; no BrowserSkill pairing claims |
| `references/owned-engine/README.md` | Skill and lifecycle references: managed/shared versus explicitly isolated state, no assumed user login |
| `references/owned-engine/ladder.md` | `references/interaction.md`: semantic targeting, diagnosed overlays, screenshot coordinates, bounded recovery and challenges |
| `references/owned-engine/network.md` | `references/network.md`: passive JSON, response-before-trigger, bounded scroll, routes, HAR, trace and sensitive state |
| `references/owned-engine/frames-and-humans.md` | Interaction and human-handoff references: scoped frames, dialogs, emulation, human decisions and shared-tab limits |
| `references/recipes/1password.md` | Native target adoption, tab-bound state preservation and narrowly authorized reading |
| `scripts/*`, runtime staging and package ignores | Intentionally omitted: loaders, doctor/onboarding, built-in OmO grant adapter and BrowserSkill daemon are not OMP interfaces |

The browser-related sections of upstream `packages/prompts-core/prompts/ultrawork/{codex,default,gemini,glm,gpt}.md`
are represented by the shared native browser guidance and the existing local SUPER workflow pointers.
They do not add another model-specific execution policy. Debugging, frontend, review-work,
SUPER Run, SUPER mode, SUPER Loop, visual-qa and visualize retain their own deliverables while routing
page work through this skill; native desktop work follows OMP's native Eval `computer`
contract (`help://eval/computer`).

## Workflow integration audit (2026-11-11)

The audit classified 69 browser-bearing instruction documents at the same OMO pin: 46 shared-skill
documents, 9 Senpi skill documents and 14 core prompt variants (27 entrypoints and 42 references).
Native command/skill loading was exercised with OMP 18.18.7.

[Source evidence](references/source-evidence.md) keeps the source validation, archive provenance,
and platform and media boundaries informed by
[OMO's source-reading skill at the same pin](https://github.com/code-yeongyu/oh-my-openagent/tree/42d5746e72bfcfb782db6b5182b70a3e9c55f1cc/packages/shared-skills/skills/ultimate-browsing).
The instructions were rewritten; the shared [Sustainable Use License](LICENSE.md) still applies.
No upstream reader engine, platform scraper, credential helper or external reader is bundled.

| Source territory | Native integration and deliberate adaptation |
| --- | --- |
| `ulw-research` entry, collection, delivery and report references in shared/Senpi skills | [SUPER Research](../super-research/SKILL.md) owns source access, browser/blocked-reader child briefs, rendered HTML extraction, native layout evaluation and scoped report captures; direct research and research within a graph do not require plain SUPER activation |
| `mass-ulw/references/planning.md` research composition | [SUPER Graph planning](../super-graph/references/planning.md) specifies source, capability, state and evidence requirements in harvest, expansion and verification handoffs |
| Shared/Senpi execution, loop, debugging and review browser criteria | Native browser evidence and explicit worker references, respecting child roles and verification limits |
| Frontend clone, grounding, audit, React instrumentation and print references | Native page operations and PDF output; existing installed project audit runners retain their actual APIs; no standalone Playwright runtime, guessed port or assumed React event schema |
| Visual QA, visualization and data/dashboard evidence | Existing scoped capture contracts and source-filter/provenance checks; no compulsory full matrix for unrelated edits |
| Core `atlas/*` QA hints and `ultrawork/*` variants | Native browser/review guidance and explicit delegated briefs; no `/playwright` alias, new Atlas role or competing execution policy |
| Shared `git-master/SKILL.md` attachment instructions | Authorized ordinary GitHub attachment UI in `references/human-handoff.md`; no CSRF/cookie extraction, private upload endpoint reconstruction or automatic publishing; no new git workflow command |

The planning entrypoint also carries the conditional source-access contract so native skill
invocations and delegated evidence readers can resolve required web evidence.
Static URLs still use `read`; research's upstream browser-for-every-source rule, worker quotas and
legacy team/load-skills APIs are not copied. Browser instructions do not implicitly activate SUPER.
Original snapshot/import CLI commands are not invented where the local report tools do not expose
them; observed HTML and provenance are saved through native file tools instead.

OMP has no equivalent guarantee for BrowserSkill's one-use cooperation context, prompted borrow and
human banner, OmOWright's merged cross-frame refs and step trace package, CloakBrowser's pinned
fingerprints or built-in OCR/CAPTCHA helpers. These are not represented by fake aliases. The native
references preserve their underlying state/consent/evidence goals using supported operations and
identify real capability gaps.

## Native contract refreshes

The duplicate shipped command manual was retired against the live **OMP 19.4.3**
`help://eval/browser` contract. This was a documentation cut, not a runtime or authorization change.

The earlier **OMP v19.1.0** refresh used
[`a7135b8f31826c878734388b648f52bed8da436e`](https://github.com/can1357/oh-my-pi/tree/a7135b8f31826c878734388b648f52bed8da436e),
not a new OMO browser import.

- [Native relay setup and limitations](https://github.com/can1357/oh-my-pi/blob/a7135b8f31826c878734388b648f52bed8da436e/packages/browser-relay/README.md):
  Chrome-hosted relay, authorized profile installation/restart or manual loading, and
  extension-frame effects in driven tabs. Installer flags follow the shipped CLI help.
- [Browser helper contract](https://github.com/can1357/oh-my-pi/blob/a7135b8f31826c878734388b648f52bed8da436e/packages/coding-agent/src/prompts/tools/browser.md)
  and [field implementation](https://github.com/can1357/oh-my-pi/blob/a7135b8f31826c878734388b648f52bed8da436e/packages/coding-agent/src/tools/browser/interactions.ts):
  HTML select choices and version-scoped Chromium fill events.
- At the same pin, `packages/coding-agent/src/prompts/tools/browser-hidden-frames.md` and
  `browser-native-window.md` supply the reports for hidden extension frames and native dialogs.
  Neither report changes consent, borrowed-page navigation or child ownership rules.

The **2026-11-13** refresh used **OMP v18.20.0**, commit
[`c308970263ae13744ea15ab67302e3dac840e266`](https://github.com/can1357/oh-my-pi/tree/c308970263ae13744ea15ab67302e3dac840e266).

- [Native browser helper/selection contract](https://github.com/can1357/oh-my-pi/blob/c308970263ae13744ea15ab67302e3dac840e266/packages/coding-agent/src/prompts/tools/browser.md):
  `console`/`errors` envelopes, cursor-based evidence, longer Eval-cell timeout inheritance for
  direct helpers and runs without an explicit timeout, owned WebKit (ABKit), default selection and
  backend capability limits. WebKit/default-selection documentation corrects an omission of
  behavior already available in 18.19; it is not represented as a new 18.20 feature.
- [Bounded diagnostic capture](https://github.com/can1357/oh-my-pi/blob/c308970263ae13744ea15ab67302e3dac840e266/packages/coding-agent/src/tools/browser/console-capture.ts):
  `entries`, `nextSeq`, cumulative overflow `dropped`, sequence filtering and shared-buffer clear
  behavior used by the evidence recipe.

The refresh updates this skill's references and `visual-qa/references/browser-setup.md` without
copying the complete native helper reference, shipping a wrapper or changing installed OMP. The
live 18.19 contract inspected during the refresh lacks the two new 18.20 diagnostic/timeout notes;
this port does not claim those behaviors on that host. Installation, relay enabling, real-session
authorization, ownership and denial-final rules remain unchanged. No browser was opened and no
runtime or extension was installed/enabled as part of this documentation refresh.

Historical implementation sources from the initial 18.18.6 check (version-specific observations
remain labeled in the references; these links do not assert the current live implementation):

- [Host/prelude facade](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser.ts)
- [Worker methods and Puppeteer run contract](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser/tab-worker.ts)
- [Network route/request/HAR types](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser/network.ts)
- [Emulation options](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser/emulation.ts)
- [Tracing options](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser/tracing.ts)
- [Dialog policy](https://github.com/can1357/oh-my-pi/blob/v18.18.6/packages/coding-agent/src/tools/browser/dialogs.ts)

The upstream documentation credits OmOWright and Tencent BrowserSkill under MIT for the systems it
drives. This port carries no copy of either implementation and does not claim its APIs are present.
Use the original repositories for their own software and licensing, not as callable OMP interfaces.

Bounded page reading is adapted from [OMO `9bdd64026240cce260a6e5e4a38b350c89036826`](https://github.com/code-yeongyu/oh-my-openagent/commit/9bdd64026240cce260a6e5e4a38b350c89036826)
using the [OMP 19.2.1 inspection helpers](https://github.com/can1357/oh-my-pi/blob/b55cd1bb664d8ab46ddc77f2a34eb47555dbf1ac/packages/coding-agent/src/prompts/tools/browser.md);
no Senpi monitor, token-budget API, or browser runtime is imported.
