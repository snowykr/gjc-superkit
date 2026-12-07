import { readFileSync } from "node:fs";
import { join } from "node:path";
import { messageText, nativeSkillDetails, nativeSkillInvocation, sameSkillPath } from "./native-skill";
import type { SuperApi, SuperContext } from "./super";

const preEditSkill = "principle-subtract-before-you-add";
const nativePreEdit = `skill://${preEditSkill}`;
const ordinaryPreEdit = "programming/references/pre-edit.md";
const decisionRoutes = {
  "principle-attack-the-premise": "After two different fixes or test changes relying on the same premise fail the same check, before choosing another change that relies on it. Repeating a command or hitting unrelated failures does not count.",
  "correct": "Before choosing how to prevent a mistake from recurring when the user asks for prevention or evidence shows the same mistake repeated. A single ordinary correction, without a prevention request, does not count.",
  "principle-make-operations-idempotent": "Before choosing or changing retry, replay, or resume behavior for an operation that can change state. Do not load for pure computations or an unrelated edit to an existing operation.",
  [preEditSkill]: "Before editing source, tests, or behavior-bearing configuration, including one-line changes. Do not load for explanation, planning, or review without edits.",
  "review-work/references/change-risk.md": "Apply blast-radius before editing a public API, persisted or wire format, or timing/lifecycle contract when safety depends on existing, older, or external consumers. Do not load for an internal edit with no affected boundary.",
  "principle-separate-before-serializing-shared-state": "Before choosing ownership or adding a lock, queue, or other serialization for concurrent writers to the same write target. Do not load for a single writer or already independent write targets.",
} as const;
const decisionSkillTag = "omp-decision-skills";
const preEditTag = "<omp-pre-edit-procedure>";
const readers = new Set(["read", "bash", "eval"]);
const editors = new Set(["write", "edit", "apply_patch", "ast_edit"]);

export function registerDecisionSkills(pi: SuperApi, skillRoot: string, skillBody: (name: string) => string,
  locked: (ctx: SuperContext, name: string) => boolean): void {
  const admitted = (commands: ReturnType<SuperApi["getCommands"]>, name: string) =>
    commands.some(command => command.source === "skill" && command.name === `skill:${name}` &&
      sameSkillPath(command.path, join(skillRoot, name, "SKILL.md")));
  const ordinaryPreEditFile = join(skillRoot, ordinaryPreEdit);
  const preEditRoute = (commands: ReturnType<SuperApi["getCommands"]>, ctx: SuperContext) => {
    if (admitted(commands, preEditSkill)) return nativePreEdit;
    if (admitted(commands, "programming")) return `skill://${ordinaryPreEdit}`;
    // With only the gated skill selected, the independent reference still has a file path.
    if (locked(ctx, preEditSkill)) return ordinaryPreEditFile;
  };
  const needsEditDelivery = () => {
    const tools = pi.getActiveTools();
    return !tools.some(name => readers.has(name)) && tools.some(name => editors.has(name));
  };

  pi.on("before_agent_start", (event, ctx) => {
    const blocks = event.systemPrompt.filter(block => !block.startsWith(`<${decisionSkillTag}>`));
    const commands = pi.getCommands();
    const routes = Object.entries(decisionRoutes).flatMap(([path, condition]) => {
      if (path !== preEditSkill) {
        const [name] = path.split("/", 1);
        return admitted(commands, name) ? [`- skill://${path}: ${condition}`] : [];
      }
      const route = preEditRoute(commands, ctx);
      if (!route) return [];
      if (needsEditDelivery()) {
        return [`- Pre-edit procedure: ${condition} With no reader available, the first direct edit call returns the procedure without changing any file; apply it before deciding what edit to submit.`];
      }
      if (route !== nativePreEdit && !pi.getActiveTools().some(name => editors.has(name) || name === "bash" || name === "eval")) return [];
      return [`- ${route}: ${condition}`];
    });
    if (routes.length) {
      blocks.push(`<${decisionSkillTag}>
Check these triggers at the decision itself, not just when classifying the request. Recheck after a failed check, a material correction, changed evidence, or a handoff/resume, before the next affected decision. A resume or a failure notice is not permission to act.
When a trigger matches, use the permitted reader to read the full current procedure before deciding, editing, or delegating that decision. A catalogue description, pointer, previous task's read, or summary does not count. A native skill invocation counts only when it delivers the full procedure for this decision. Read again when the same principle applies to a new decision or material evidence reopens it; reuse the read for an unchanged decision. Do not read unmatched routes. If a required read cannot be made, report the limit before acting on the affected choice; do not route around tool restrictions.
${routes.join("\n")}
In the final user-facing reply or handoff, put each applied principle's exact ID and the concrete decision it changed or confirmed together, then give the evidence. Follow the route or reference's receipt format. A named test result without a decision does not count, nor does a progress message. Omit unread or unmatched principles. Keep requested output formats and specialist scope; use an existing evidence field when applicable.
</${decisionSkillTag}>`);
    }
    if (blocks.length !== event.systemPrompt.length || routes.length) return { systemPrompt: blocks };
  });

  let delivered = false;
  const preEditBody = (route: string) => route === nativePreEdit
    ? skillBody(preEditSkill) : readFileSync(ordinaryPreEditFile, "utf8").trim();
  const procedure = (body: string) => `${preEditTag}\n${body}\n</omp-pre-edit-procedure>`;
  const directEditRoute = (ctx: SuperContext) => {
    if (!pi.getActiveTools().some(name => editors.has(name))) return;
    const route = preEditRoute(pi.getCommands(), ctx);
    // Native ON with a reader already has its own decision route. The ordinary
    // route checks delivery so a denied read cannot count as preparation.
    if (route !== nativePreEdit || needsEditDelivery()) return route;
  };
  pi.on("context", (event, ctx) => {
    delivered = false;
    const route = directEditRoute(ctx);
    if (!route) return;
    // Only a procedure delivered to the model counts. Parallel edits in the
    // first assistant batch must all be blocked before any write takes effect.
    const request = event.messages.findLastIndex(message =>
      (message.role === "user" && message.attribution !== "agent" && message.synthetic !== true) || nativeSkillDetails(message));
    const body = preEditBody(route);
    delivered = event.messages.slice(request + 1).some(message => {
      if (message.role !== "toolResult" || typeof message.toolName !== "string") return false;
      const text = messageText(message);
      if (message.isError === true) return editors.has(message.toolName) && text.includes(procedure(body));
      return route !== nativePreEdit && readers.has(message.toolName) && text.includes(body);
    });
    if (route !== nativePreEdit) return;
    const invocation = event.messages[request];
    const details = invocation && nativeSkillDetails(invocation);
    if (details?.name === preEditSkill && sameSkillPath(details.path, join(skillRoot, preEditSkill, "SKILL.md"))) {
      delivered ||= nativeSkillInvocation(messageText(invocation))?.body === body;
    }
  });

  pi.on("tool_call", (event, ctx) => {
    if (!editors.has(event.toolName) || delivered) return;
    const route = directEditRoute(ctx);
    if (!route) return;
    return { block: true, reason: `No file was changed. Apply this procedure before deciding what edit to submit.\n${procedure(preEditBody(route))}` };
  });
}
