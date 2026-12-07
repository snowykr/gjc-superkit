---
name: improve-task-prompt
description: "Deepen the method and evidence in a task, then rewrite the prompt without expanding scope."
disable-model-invocation: true
---

# Improve a task prompt

Make the task deeper, not bigger. Before the rewrite, answer four questions:

1. What would a top practitioner do here that the current prompt doesn't ask for?
2. What raw material would they start with instead of a processed summary? Name the actual input, recording, dataset, source, or missing evidence.
3. Which specific methods and tools would let them distinguish the serious alternatives? Explain what each necessary method would reveal.
4. What evidence could an independent observer or the actual consumer use to tell whether the result is right? Name the observable result and, where useful, what would disprove it.

Then give a standalone, paste-ready prompt asking for that work. Carry forward the original scope, permissions, deliverable, and constraints. Ask the future agent to prototype material choices a permitted reversible experiment can settle and to recommend an option from the results. Leave product and preference choices an experiment can't settle with the user. Do not run the rewritten prompt.

For example, sharpen “Find out why the jobs run twice; don't fix it” to “Trace one duplicated job from enqueue through retry. Use the event log and owning code to distinguish two enqueues from redelivery of one event. Cite the evidence, state what it cannot settle, and don't change code.”
