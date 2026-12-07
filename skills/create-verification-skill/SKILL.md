---
name: create-verification-skill
description: "Author and prove a project-local skill that drives the real app and leaves a maintainable feature map."
disable-model-invocation: true
---

# Create a verification skill

Generate `verify-<app>/SKILL.md` and a feature map for the next agent to use cold. A one-off “verify this feature” calls for a real-surface run, not authoring or installing a skill.

## 1. Discover the app and its baseline

Read the project's documented launch path, build and runtime configuration, and actual entry points. Identify the primary surface (web, desktop, CLI/TUI, API, mobile or library), note the others, and recover the prerequisites, readiness signal, data/auth setup, and evidence the surface exposes. Ask only for what the repo and authorized environment cannot answer.

Reuse an existing harness if it reaches the user surface. Otherwise choose the applicable browser, desktop, terminal/PTY, HTTP/API, or other real-consumer route. Establish whether separate ports, profiles and data let two runs coexist; if not, prohibit a second drive on the shared instance. Don't drive someone else's session or replace needed isolation with a live service.

Confirm the documented baseline reaches usable readiness before writing launch steps. Report a broken baseline precisely instead of teaching around a product defect. If authorized, create clearly marked scratch scaffolding only for an unrelated missing prerequisite that does not change the behavior being verified, and remove it in cleanup.

## 2. Write the verifier

Follow the [skill drafting contract](../skill-authoring/SKILL.md#draft-and-validate). Use `name: verify-<app>` and a description naming the app, surface and trigger. Write only to the authorized host-supported project skill location or the requested draft location; reuse the project's established convention when supported. Use the project's actual commands and selectors, not placeholders:

- **Launch:** state the exact start command and readiness signal. Reach usable state from empty, isolated data, including migrations and seed data. For a short-lived CLI or TUI, prepare once as needed, then start each drive in its own isolated session.
- **Doctor:** a read-only check for the intended build, instance ownership and usable prerequisites, not just a responding port.
- **Drive:** exercise the real user path, not internal setters or test-only endpoints. Prefer stable handles such as accessible names, prompt text or route paths. Substitute an external dependency only at an existing production boundary where authorized and identify the coverage gap.
- **Evidence:** specify where to capture the action, resulting state, relevant side effects, build or revision, expected and observed results, and limits. Observe what writes, network effects or other changes an approved dry run actually skips; don't trust the mode's name. Keep sensitive values out of retained records.
- **Cleanup:** after success or failure, stop only instances the run owns, never by process name. Remove owned scratch state, keeping evidence at the named location outside that state.
- **Helpers:** make each shipped helper executable and document its exact invocation in the skill.

## 3. Seed the feature map

Write `features/README.md` and one entry per identified feature, starting with the top three to five when available. Discover features from actual routes, commands, menus or project docs. Index the entries and document shared preconditions and evidence conventions. Each entry starts with the user-visible behavior and its observable completion and uses these headings: `Sub-features`, `How to get to it (user POV)`, `Driving it with <harness>`, and `Gotchas`.

List real entry points and record which were exercised; verifying one does not verify the others. If fixtures lack an entitlement or data needed for an entry, report that unmet prerequisite in the result and `Gotchas`, not a weaker success path. See the [illustrative feature map](references/feature-map-example/README.md).

## 4. Prove it locally and hand off

Follow the written instructions end to end from empty state: Launch, Doctor, drive one mapped feature on the real surface, capture evidence, and clean up. Correct failed guide steps and follow cleanup after every attempt. After cleanup, confirm the evidence still exists at the named location. For a stand-in run, list every setup step the stand-in performed that the target will not, and leave those steps and any other real-target gaps unverified.

Deliver the skill, map, exercised entry point and retained evidence. If the run, proof, or authorized destination is unavailable, return an editable draft, the exact blocker and the unverified scope. This procedure does not authorize dependency or managed-skill installation, product fixes, unapproved target side effects, or publication. Point to [Maintain a verification skill](../maintain-verification-skill/SKILL.md) for upkeep; suggest a cadence only if asked.

Source: [pinned pstack procedure](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/create-verification-skill/SKILL.md). [Attribution and license](../superstack/ATTRIBUTION.md).
