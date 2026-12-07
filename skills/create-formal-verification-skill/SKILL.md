---
name: create-formal-verification-skill
description: "Author a project-local skill that checks a consequential invariant with a reproducible formal tool and a negative control."
disable-model-invocation: true
---

# Create a formal verification skill

Leave a reusable method another agent can run on a change, not just a proof transcript. A one-off property check does not authorize writing a skill.

## 1. Pick one consequential property

Start in the user-named area or choose a promise whose violation harms users and that example tests seldom exercise. Trace the covered files, functions, state owners and relevant callers. State the promise and the harm in plain language. Use [Check one property](../superstack/references/formal-check.md#check-one-property) to choose the cheapest approved local checker that answers the question and define its scope. Generated-input runs on the real code may be useful when a code-level verifier is unavailable; report them as tests, not a proof.

## 2. Write the reusable check

Follow the [skill drafting contract](../skill-authoring/SKILL.md#draft-and-validate). Write only the authorized project skill, model, properties and harness, or the requested editable draft. Use the project's actual names and paths. Give the next agent:

- The verified property and harm, the covered files and functions, the [code correspondence](../superstack/references/formal-check.md#establish-correspondence), and the commit or exact working inputs last confirmed to match it.
- One short reproducible invocation using the resolved, approved tool version and stated inputs, bounds and assumptions. Describe what completion within scope proves, what a relevant violation looks like, and how a modeling issue or a run failure differs from a product bug.
- Instructions to tell whether a change affects covered behavior, reconcile the verification after an intended change, and advance the sync record only once correspondence with the new inputs is established. Do not use HEAD as proof of a different dirty tree.

For TLA+ result interpretation or optional Lean diagrams, name [Check and diagram formal models](../check-and-diagram-formal-models/SKILL.md) in the generated skill. Don't copy release-specific reporter commands, options or paths into it.

## 3. Prove the generated instructions on a real-code break

Follow the written method as the next agent would. Establish the unchanged baseline and then, in authorized isolated scratch only, break the property in the **real code** that the check covers, such as removing a guard or reordering steps. Use the shared [negative-control technique](../superstack/references/formal-check.md#calibrate-with-a-negative-control) to connect that break to the exact verifier inputs. The check must expose the intended violation. If it misses it, correct the verification or instructions rather than making the break easier to catch. A hand-edited model can demonstrate sensitivity of a property but is not itself a scratch product mutation or evidence that the verifier ran against changed code.

Discard the scratch break and any owned run state; keep the evidence separately. Rerun the unchanged inputs with the written method and recover the baseline: passing within scope or failing only on the findings you can explain. Don't weaken the property or change the product to obtain a pass. If proof, a real-code control, a required tool, permission, or the authorized destination is missing, give an editable draft and the exact blocker rather than calling the method proved.

## 4. Hand off

Report the property and harm, tool and why it fits, run command, exact inputs and bounds, negative-control and unchanged results, findings in implementation terms, and what remains outside scope. Don't install dependencies or skills, publish, or cause unapproved target side effects as part of the procedure. Point to [Maintain a formal verification skill](../maintain-formal-verification-skill/SKILL.md) for drift; suggest a second target only if the investigation identified a close one.

Source: [pinned pstack procedure](https://github.com/backnotprop/pstack/blob/c3fd8951cf011a176f0885005688110bc66e4f8d/skills/create-formal-verification-skill/SKILL.md). [Attribution and license](../superstack/ATTRIBUTION.md).
