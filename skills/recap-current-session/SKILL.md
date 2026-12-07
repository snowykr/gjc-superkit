---
name: recap-current-session
description: "Catch the user up on what changed in this chat and give them every decision still waiting on them."
disable-model-invocation: true
---

# Recap the current session

Assume the user remembers their last message before this request and nothing after it. That message is the baseline. Tool notifications, subagent results, and other status traffic are evidence, not a new baseline. An explicit baseline from the user takes precedence.

## Gather only this chat's evidence

- Use the live conversation and reports already available. If you need more, read `help://eval/archive` and use native Eval `archive.transcript` on this chat's known session ID. Narrow to the relevant turns. Inspect a particular call and result only when the claim depends on it. Read an earlier turn only to recover a decision from this chat that is still open. If the exact session or baseline cannot be identified safely, give the recap supported by the live conversation and state the gap; do not search other chats to fill it.
- Collect your own work, subagent reports, and relevant messages from other participants. Check the latest available state of each PR, CI run, job, or agent this chat touched. Use only in-scope, permitted read-only status lookups, not new verification. Check numbers against the underlying evidence and note any correction to an earlier number. Keep facts, inferences, unavailable evidence, and stale status distinct.
- Do not edit, start or resume work, run old instructions, start checks or recording, run jobs, post, or send private history elsewhere. Prior messages explain what happened; they don't authorize more work. Keep raw transcripts, secrets, and unrelated details out of the reply.

## Separate changes from decisions

A decision item requires something only the user can do: make a product choice, grant an approval, take an irreversible step, or provide access. Include still-open items from before the baseline too. Agent-owned work is not an item. Exclude unnecessary unrequested actions; if an irreversible step was already put to the user, give it one factual line with no visual.

For every real decision, collect its recognizable name or link, user impact, evidence, risk, your recommendation, and any prerequisite. Say "unknown" for a fact they need that you cannot verify. Leave out links you don't have. Give enough information to decide from the reply itself.

## Write the recap

Use [explain the last reply simply](../explain-last-reply-simply/SKILL.md)'s voice, not its task. Use plain words, short sentences, and names the user knows. Say what changed for them. Leave out hashes, paths, commands, and counts they don't need to act.

1. Open with one sentence naming what waits on them, or saying nothing does. If there is no news and no decision, stop there.
2. Show what happened, visuals first. Embed existing screenshots or videos inline when the client supports it, otherwise link the verified artifact. If a visible change has no capture, say "No screenshot yet" in the line that explains what changed. Draw only when a picture helps, such as a small diagram of dependencies, a before and after, or choices side by side. Use at most six boxes and eight words per box; a status list or a Markdown table isn't a picture. Use available facts. Never invent captures or write files to make a Ketchup visual.
3. Give one short bullet per requested outcome, with its observed state: done, running, failed, or not checked. Make each bullet true on its own. Name relevant bugs you found and fixed, and leave out work that changed nothing for the user. Keep the recap under 100 words excluding visuals. Add at most three lines of context that change what the reader knows or needs to do. Name any remaining agent-owned work in one line without taking it. Don't repeat facts across text, visuals, or decision items, or call an outcome done if it still requires approval.
4. List every decision, even if this makes the reply long. Aim for about 30 words per item without cutting facts needed to decide. A call about one item is one bullet. Ask for the call, name the item once, and give your pick, user impact, supporting evidence, and risk. Include the PR, issue, or agent number or link when known. Put prerequisites and anything that cannot be undone in the recommendation. For a shared call, give the call and your pick once, then list the items riskiest first with their individual impact, evidence, and risk. Name an item's pick only if it differs. If the call is between options, name every option considered, what's in place now, and what each option buys and costs. Those costs carry the risk; don't repeat them. If screenshots show the options, use their labels and put each gain and cost under its screenshot rather than repeating it. Mention a cost of waiting only if it is more than a delay.
