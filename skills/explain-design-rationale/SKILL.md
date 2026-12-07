---
name: explain-design-rationale
description: "Explain a design decision or tradeoff from the historical record and cite its evidence."
disable-model-invocation: true
---

# Explain design rationale

Answer what led to the choice, not what you imagine would justify it now. Do not change the system.

1. Identify the exact behavior, limit, or choice the user asks about. Find the commit and review or decision discussion that introduced it. Follow relevant later changes so you don't attribute a current choice to a superseded reason.
2. Read what the participants wrote about the problem, constraints, alternatives, tradeoffs, and evidence. If the trail is thin, look in relevant issues, design notes, postmortems, tests, or measurements that were available when the decision was made. Verify references before citing them. Use current code to check what still holds, not to infer a person's intent.
3. Lead with the supported answer. Cite the record next to the decision it supports, distinguish recorded rationale from your inference, and say which questions the record doesn't answer. If the record doesn't justify a threshold or speak to an alternative, don't invent an explanation.

For a question such as "why does this input fail now?", explain the causal path with [how code works](../explain-how-code-works/SKILL.md). Bring in historical rationale only if it answers a separate part of the question.
