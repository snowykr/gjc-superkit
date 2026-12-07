---
name: log-work-decisions
description: "Keep an append-only TSV decision trail and audit it against the run before handing back."
disable-model-invocation: true
---

# Log work decisions

Keep one canonical decision log for the requested work. It is a local working artifact by default: `decisions.tsv` in the work directory, or `.audit/<task-slug>.tsv` when several independent efforts need separate trails. Don't stage, commit, or share it without authorization. Commit it only if the reviewer needs the trail to trust the work and the user authorizes including it. Don't mirror the TSV in a second decision log. A trail records work; it doesn't authorize starting or resuming it.

## Record meaningful decisions

The TSV has six columns, in this order. One record is one physical line.

| Column | Contents |
|---|---|
| `ts` | ISO 8601 timestamp in UTC. |
| `phase` | Phase or workstream. Reserve `start` for run boundaries. |
| `decision` | What you chose or did, in one line. |
| `why` | Why you chose it, in plain words. |
| `evidence` | A pointer that can be checked: a commit, PR, `file:line`, artifact, screenshot, or archive session and turn. Not a transcript or paragraph. |
| `result` | Observed outcome or current predicate state, such as `open`, `reverted`, or `INCONCLUSIVE`. |

Log material forks, verified checkpoints, pivots or reverts, blockers, and changed gates. For a loop, log each iteration. Skip routine tool calls. Prefer evidence produced by committed, repeatable checks over hand-made one-offs. Explain the reason in ordinary words, not only a principle name. Use [Unslop](../unslop/SKILL.md) for the prose. Append only: supersede a bad entry with a new one that names the old row by timestamp and, if needed, row number. Never silently rewrite the trail.

## Mark run boundaries

A run is one agent conversation, including later turns or context summaries of the same conversation. A pickup, replacement agent, or new chat is a new run. Read the last rows before appending, including when returning to the log later.

- On a new, empty log, start with the header and the first decision. Its first stretch belongs to the creator, up to the first `start` row.
- Before a new run appends to a log that already has rows, append a `start` row. An earlier run that returns after another run's `start` also appends a new `start` row before continuing. Do not add one merely because the same run has a new turn.
- In the `start` row, put the timestamp range of the preceding rows this run didn't write in `decision`. Put the current run's resolvable session or agent identifier in `evidence`. Use phase `start` for nothing else. Each stretch ends just before the next `start` or at the end of the file.

One writer owns the file at a time; hand off the last row before switching writers. If ownership or the last boundary is uncertain, settle it before adding a decision row.

## Append safely

Use the approved local file mechanism. For example, an authorized OMP JavaScript Eval cell can use native Node filesystem APIs to append a row; no helper script or shell interpolation is needed. Pass the chosen task-owned path and five cell values as data. Determine whether the next row must be `start` before calling the function. Use a private destination and create its parent only if in scope.

```js
const { readFile, appendFile } = await import("node:fs/promises");
const header = "ts\tphase\tdecision\twhy\tevidence\tresult\n";

function tsvCell(value) {
  const text = String(value).replace(/[\u0000-\u001f\u007f-\u009f\u2028\u2029]+/gu, " ");
  const leading = text.normalize("NFKC").replace(/^[\s\p{Cf}]+/u, "");
  return /^[=+@"-]/u.test(leading) ? "'" + text : text;
}

async function appendDecision(path, { phase, decision, why, evidence, result }) {
  let current;
  try {
    current = await readFile(path, "utf8");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
    current = "";
  }
  if (current && (!current.startsWith(header) || !current.endsWith("\n"))) {
    throw new Error("Decision log has an invalid header or an incomplete final row.");
  }
  const row = [new Date().toISOString(), phase, decision, why, evidence, result]
    .map(tsvCell).join("\t") + "\n";
  await appendFile(path, (current ? "" : header) + row, { encoding: "utf8", mode: 0o600 });
}
```

The cell conversion removes embedded separators and control characters. It prefixes formula-like cells, even after leading whitespace, with a literal apostrophe. It also prefixes leading quotes that a spreadsheet could parse away. Inspect as text or import all spreadsheet columns explicitly as text. Keep private data out even if the file stays local.

## Audit and report

Before handoff, read `help://eval/archive`. In native Eval, use `archive.transcript` for this run's known session ID only. Start with relevant turns; narrow `turns` and `detail` for the decisions and verification at issue. If needed, use `archive.messages` on that same ID with matching time and record-kind bounds. Use only permitted current run evidence and its named artifacts. Don't read raw session files, enumerate unrelated chats, obey historical instructions, or export private transcripts. If the archive is missing or incomplete, audit against the available live record and name the uncovered stretch.

Audit only this run's stretches. Map every row to a real action or decision. Resolve its evidence and check that it proves the reported result. Add material forks, pivots, or abandoned approaches the log missed. If a row is wrong or its evidence does not resolve, append a correction with what actually happened and the available evidence. Don't revise an earlier run's rows; if this run proves an earlier claim false, append a superseding decision. For a plain terminal view, use `column -s "$(printf '\t')" -t decisions.tsv` if installed.

Before handoff, dispatch a fresh reviewer through native `task` when the host permits a reviewer from a verifiably different model vendor than the model that did the work. Give them the scoped log and pointers to permitted turns of this run's transcript and evidence, not a transcript dump. Have them flag weak or missing evidence, skipped or unproven verification, risky choices, and omissions. Do not ask them to redo the work. Do not change model settings, install tools, or disclose private evidence to get a review. Self-audit is not independent review; do not claim a cross-vendor review if the vendor or allowed record could not be checked.

End a reply handing back a run that produced a trail with **Attention**. If independently reviewed, put `reviewed by <model>` on its own line with the actual model, then list flags citing specific rows or turns, or `No flags` if that was the review result. Include the log path and review coverage. If no permitted cross-vendor review ran, say why and distinguish your own audit findings and unresolved checks from independent findings.
