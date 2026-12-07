import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerDecisionSkills } from "./decision-skills";
import { registerGoalContinuation } from "./goal-continuation";
import { nativeSkillInvocation, sameSkillPath, skillInvocationHeader } from "./native-skill";
import { registerContinuationControls } from "./super-control";
import { createSuperstack, superstackPrefix } from "./superstack";
import type { SkillGateHost } from "./superstack-skills";

export type SuperSessionEntry = {
  readonly type: string; readonly customType?: string; readonly data?: unknown; readonly mode?: string; readonly message?: unknown;
  readonly timestamp?: string; readonly content?: unknown; readonly details?: unknown; readonly attribution?: string;
  readonly display?: boolean; readonly excludeFromContext?: boolean;
};
export type SuperGoalEvent = {
  readonly goal?: { readonly id?: string; readonly objective?: string; readonly status?: string; readonly createdAt?: number } | null;
};
type NativeModes = {
  readonly goal: { readonly status: "inactive" | "active" | "paused"; readonly objective?: string };
  readonly plan?: { readonly status: "inactive" | "active" | "paused" };
  readonly loop?: { readonly status: "inactive" | "active" | "paused" };
};

export interface SuperContext {
  readonly skills?: readonly { name: string; filePath: string }[];
  cwd: string;
  model?: { id: string };
  mode?: string;
  isIdle?(): boolean;
  hasPendingMessages?(): boolean;
  getAsyncJobSnapshot?(): { running: readonly unknown[]; delivery: { queued: number; delivering: boolean; pendingJobIds: readonly string[] } } | null;
  runEphemeralTurn?(options: { promptText: string; tools: false; minimizeEffort: boolean; purpose: string }): Promise<{ replyText: string; assistantMessage: { stopReason: string } }>;
  agent: { kind: "main" | "sub" };
  sessionManager: {
    getSessionId(): string;
    getBranch(): readonly SuperSessionEntry[];
    getEntries?(): readonly SuperSessionEntry[];
    ensureOnDisk?(): Promise<void>;
  };
  sessionModes?: {
    getState(): NativeModes;
    set(request: { readonly mode: "goal"; readonly action: "pause" | "resume" }): Promise<
      { readonly ok: true; readonly changed: boolean; readonly state: NativeModes } |
      { readonly ok: false; readonly code: string; readonly message: string }
    >;
  };
  ui: {
    notify(message: string, level: "warning" | "info"): void;
    getEditorText?(): string;
    onTerminalInput?(handler: (data: string) => undefined): () => void;
    readonly composer?: {
      addDecorator(decorator: (text: string) => readonly {
        readonly from: number; readonly to: number; readonly s: string; readonly label?: string;
      }[]): () => void;
    };
  };
}
interface InputEvent { text: string; source: "interactive" | "rpc" | "extension" }
interface InputEventResult { text?: string; handled?: boolean }
interface SuperMessage { customType: string; content: string; display: false }
type ContextMessage = Record<string, unknown>;
type ToolCallBlock = { readonly block: true; readonly reason: string };
export type SuperStopEvent = {
  readonly signal: AbortSignal;
  readonly messages: readonly Readonly<ContextMessage>[];
  readonly stop_hook_active: boolean;
};
export interface SuperApi {
  readonly pi?: SkillGateHost;
  registerCommand(name: string, options: { description: string; handler: (args: string, ctx: SuperContext) => Promise<void> }): void;
  getCommands(): readonly { readonly name: string; readonly source: string; readonly path?: string }[];
  getActiveTools(): readonly string[];
  sendUserMessage(content: string): void | Promise<void>;
  sendGuardedMessage?(message: SuperMessage & { attribution: "agent"; details: { sessionId: string; goalId: string; attempt: string } },
    admit: () => boolean): Promise<boolean>;
  registerFlag(name: string, options: { description: string; type: "boolean"; default: boolean }): void;
  getFlag(name: string): boolean | string | undefined;
  appendEntry(customType: string, data: unknown): void;
  on(event: "input", handler: (event: InputEvent, ctx: SuperContext) => InputEventResult | void | Promise<InputEventResult | void>): void;
  on(event: "tool_call", handler: (event: { toolName: string; input: Record<string, unknown> }, ctx: SuperContext) => ToolCallBlock | undefined | Promise<ToolCallBlock | undefined>): void;
  on(event: "tool_result", handler: (event: { readonly toolName: string; readonly details?: unknown }, ctx: SuperContext) => {
    readonly content: { readonly type: "text"; readonly text: string }[];
    readonly details: object;
    readonly isError: true;
  } | undefined): void;
  on(event: "goal_updated", handler: (event: SuperGoalEvent, ctx: SuperContext) => void): void;
  on(event: "agent_start", handler: (event: unknown, ctx: SuperContext) => void): void;
  on(event: "agent_end", handler: (event: { readonly messages: readonly Readonly<ContextMessage>[];
    readonly awaitingAsyncWork?: boolean }, ctx: SuperContext) => void | Promise<void>): void;
  on(event: "message_start" | "message_end", handler: (event: { readonly message: Readonly<ContextMessage> }, ctx: SuperContext) => void): void;
  on(event: "session_start" | "session_switch" | "session_branch" | "session_tree" | "session_compact", handler: (event: unknown, ctx: SuperContext) => void | Promise<void>): void;
  on(event: "before_agent_start", handler: (event: { prompt: string; reason?: "prompt" | "revive"; systemPrompt: string[] }, ctx: SuperContext) => { systemPrompt: string[]; message?: SuperMessage } | undefined): void;
  on(event: "context", handler: (event: { messages: ContextMessage[] }, ctx: SuperContext) => { messages: ContextMessage[] } | undefined): void;
  on(event: "session_stop", handler: (event: SuperStopEvent, ctx: SuperContext) => { continue: true; additionalContext: string } | undefined): void;
}

// Keep persisted session keys, policy markers and shipped CLI flags stable.
const stateType = "omo-ultrawork:state";
const skillRoot = fileURLToPath(new URL("../../skills/", import.meta.url));
const superCommand = "super";
const literalTaskWorkflows = new Set(["improve-task-prompt", "restate-user-intent", "reframe-with-domain-terms", "unslop"]);
const skillBodies = new Map<string, string>();

export function admittedShippedSkill(pi: Pick<SuperApi, "getCommands">, ctx: SuperContext, name: string): boolean {
  const skills = ctx.skills;
  // Native skill commands can be disabled independently of the readable skill registry.
  const path = skills ? skills.find(skill => skill.name === name)?.filePath : pi.getCommands().find(command =>
    command.source === "skill" && command.name === `skill:${name}`)?.path;
  return sameSkillPath(path, join(skillRoot, name, "SKILL.md"));
}

function shippedSkillBody(name: string): string {
  const cached = skillBodies.get(name);
  if (cached !== undefined) return cached;
  const body = readFileSync(join(skillRoot, name, "SKILL.md"), "utf8").replace(/^---\r?\n[\s\S]*?\r?\n---\r?\n/, "").trim();
  skillBodies.set(name, body);
  return body;
}
export const superDirective = shippedSkillBody(superCommand).split("<ultrawork-mode>")[1].split("</ultrawork-mode>")[0];
const segmentEnd = String.raw`(?![-_.]?[A-Za-z0-9])`;
// A mode invocation leads the input; mentions inside the task remain ordinary text.
const invocationStart = String.raw`^\s*\/?`;
const invocationEnd = String.raw`(?=[\s:.,!?]|$)`;
const workflowEnd = segmentEnd + String.raw`(?!\.[/\\])` + invocationEnd;
const nativeGoalInvocation = new RegExp(invocationStart + superCommand + segmentEnd + invocationEnd, "i");
const nativeKeyword = /(?<![\p{L}\p{N}_./\\-])(?<!::)(?:ultrathink|orchestrate|workflowz|jevify)(?![\p{L}\p{N}_/\\-])(?!\.[\p{L}\p{N}_-])(?!\()/u;
const superPolicyBlock = /^<(?:om[op]-ulw-policy|omp-ulw-continuation-paused)>/;
type Workflow = { readonly name: string; readonly pattern: RegExp; readonly nativeKeyword?: string };
const workflows: readonly Workflow[] = [
  ...([
    ["super-graph", "workflowz"],
    ["super-plan", "ultrathink"],
    ["super-loop", "orchestrate"],
    ["super-run", "orchestrate"],
    ["super-research", "workflowz"],
  ] as const).map(([name, nativeKeyword]) => ({
    name, nativeKeyword, pattern: new RegExp(invocationStart + name + workflowEnd, "i"),
  })),
  ...["browser", "debugging", "review-work", "eval-integrity", "visual-qa", "visualize", "frontend", "data-scientist", "unslop", "reflection", "refactor"].map(name => ({
    name, pattern: new RegExp(invocationStart + name + String.raw`(?=\s|$)`, "i"),
  })),
];

const slashSkill = /^\s*\/skill:([\w-]+)(?=\s|$)\s*/;

/** SUPER ignores quoted code and already-expanded directive/pointer blocks. */
export function visibleSuperText(text: string): string {
  const mask = (value: string) => value.replace(/[^\r\n]/g, "\0");
  if (/\[IMPORTANT:\s*User invoked the "[^"\r\n]+" skill; follow its instructions\./i.test(text) ||
    /^\s*(?:\[(?:[A-Z][A-Z0-9_-]{2,}|[\w.-]+ -> [\w.-]+)\]|[A-Z][\w.-]{0,30} \([^()\s]{1,40}\)(?:, | to )[\w.-]{1,40}:)/.test(text)) {
    return mask(text);
  }
  text = text.replace(/<(om[op]-[a-z0-9-]+-pointer|ultrawork-mode|om[op]-(?:ulw|ultrawork)-reminder)>[\s\S]*?<\/\1>/gi, mask);
  const fences = /^ {0,3}(`{3,}|~{3,})[^\n]*(?:\n|$)/gm;
  for (;;) {
    const opening = fences.exec(text);
    if (!opening) break;
    const closing = new RegExp(`^ {0,3}${opening[1][0]}{${opening[1].length},}[ \\t]*\\r?$`, "gm");
    closing.lastIndex = fences.lastIndex;
    const end = closing.test(text) ? closing.lastIndex : text.length;
    text = text.slice(0, opening.index) + mask(text.slice(opening.index, end)) + text.slice(end);
    fences.lastIndex = end;
  }
  return text.replace(/(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\1(?!`)/g, mask)
    .replace(/^ {0,3}>[^\n]*/gm, mask)
    .replace(/"[^"\n]*"|\u201C[^\u201D\n]*\u201D/g, mask)
    .replace(/(?<![a-z0-9+.-])[a-z][a-z0-9+.-]*:\/\/[^\s<>"'`]+/gi, mask)
    .replace(/\b(?:do\s+not|don['\u2019]t|dont|never)\s+(?:load|use|run|invoke|start|trigger|arm|enable)\b[^.;:!?\n]*?(?=[.;:!?\n]|\s(?:but|then|instead|however)\b|\s[\u2014\u2013-]\s|$)/gi, mask);
}

/** Preserve workflow identity while excluding expanded skill reference prose. */
export function superRequest(prompt: string): { text: string; workflow?: string; invocationLength: number; literalTask?: true } {
  let text = prompt;
  let workflow: string | undefined;
  let invocationLength = 0;
  const expanded = nativeSkillInvocation(prompt);
  const skill = /^\s*\[IMPORTANT:\s*User invoked the "([^"\r\n]+)" skill;/.exec(prompt);
  if (expanded) {
    text = expanded.args;
    workflow = expanded.name;
  } else if (skill && !skillInvocationHeader.test(prompt)) {
    // Keep intent classification for abbreviated envelopes; they do not deduplicate pointers.
    text = prompt.trimEnd().match(/\r?\n\[Skill directory: [^\r\n]+\]\r?\nResolve relative paths in this skill[^\r\n]*(?:\r?\nUser: ([\s\S]*))?$/)?.[1] ?? "";
    workflow = skill[1];
  } else {
    const command = slashSkill.exec(prompt);
    if (command) {
      text = prompt.slice(command[0].length);
      workflow = command[1];
    } else {
      const visible = visibleSuperText(prompt);
      const stack = superstackPrefix(visible);
      if (stack) {
        workflow = "superstack";
        invocationLength = stack.length;
      } else {
        for (const candidate of workflows) {
          const match = candidate.pattern.exec(visible);
          if (!match) continue;
          workflow = candidate.name;
          invocationLength = match[0].length;
          break;
        }
        if (!workflow) invocationLength = nativeGoalInvocation.exec(visible)?.[0].length ?? 0;
      }
    }
  }
  // In a text transformation, command-like arguments are the material to rewrite.
  if (workflow && literalTaskWorkflows.has(workflow)) return { text, workflow, invocationLength, literalTask: true };
  const remaining = visibleSuperText(text.slice(invocationLength));
  const start = remaining.length - remaining.trimStart().length;
  const keyword = nativeKeyword.exec(remaining.slice(start));
  if (keyword?.index === 0) invocationLength += start + keyword[0].length;
  return { text, workflow, invocationLength };
}

export function registerSuper(pi: SuperApi, stackKeyword?: (text: string, timestamp: unknown) => boolean,
  loadRecoveryHost?: Parameters<typeof registerGoalContinuation>[2]): void {
  pi.registerFlag("omo-ultrawork-disabled", { description: "Disable automatic SUPER mode activation", type: "boolean", default: false });
  pi.registerFlag("omo-ulw-workflows-disabled", { description: "Disable SUPER workflow pointers and Superstack routing", type: "boolean", default: false });
  const stack = createSuperstack(pi, {
    path: join(skillRoot, "superstack", "SKILL.md"),
    body: () => shippedSkillBody("superstack"),
    visible: visibleSuperText,
  }, stackKeyword);
  let armed = false;
  let rearmed = false;
  let inputSource: InputEvent["source"] | undefined;
  let commandPending = false;
  let continuationFingerprint: string | undefined;
  let consecutiveContinuations = 0;
  const resetProgress = (fingerprint?: string) => { continuationFingerprint = fingerprint; consecutiveContinuations = 0; };
  const continuation = registerContinuationControls(pi, resetProgress);
  const recoverGoal = registerGoalContinuation(pi, ctx => {
    if (armed && !pi.getFlag("omo-ultrawork-disabled") && continuation.isEnabled() && !continuation.isStopped(ctx)) {
      return continuation.activeOwnedGoalId(ctx);
    }
  }, loadRecoveryHost);

  const withNativeKeyword = (text: string, ctx: SuperContext): InputEventResult | undefined => {
    if (ctx.agent.kind !== "main" || pi.getFlag("omo-ulw-workflows-disabled")) return;
    const visible = visibleSuperText(text);
    for (const workflow of workflows) {
      if (!workflow.nativeKeyword) continue;
      const match = workflow.pattern.exec(visible);
      if (!match) continue;
      const end = match[0].length;
      if (!/^(?:\s|$)/.test(visible.slice(end))) return;
      // A user-supplied native word, even quoted or negated, owns selection.
      if (nativeKeyword.test(text.slice(end))) return { text };
      // Put the trigger before arguments so an unclosed fence cannot hide it.
      return { text: `${text.slice(0, end)} ${workflow.nativeKeyword}${text.slice(end)}` };
    }
  };

  for (const event of ["session_start", "session_switch", "session_branch", "session_tree"] as const) pi.on(event, async (_payload, ctx) => {
    continuation.restore(ctx, event);
    const restored = stack.restore(ctx, event !== "session_start");
    armed = false;
    rearmed = false;
    inputSource = undefined;
    commandPending = false;
    resetProgress();
    for (const entry of ctx.sessionManager.getBranch()) {
      if (entry.type === "custom" && entry.customType === stateType && typeof entry.data === "boolean") armed = entry.data;
    }
    await restored;
  });
  pi.on("session_compact", () => { rearmed = armed; });
  pi.on("input", (event, ctx) => {
    if (event.source !== "extension") {
      const stackInput = stack.input(event.text, ctx);
      if (stackInput) {
        if ("text" in stackInput) inputSource = event.source;
        return stackInput;
      }
    }
    inputSource = event.source;
    if (event.source !== "extension") {
      resetProgress();
      continuation.expectGoal(ctx, undefined);
    }
    const connected = event.source === "extension" ? undefined : withNativeKeyword(event.text, ctx);
    if (connected) return connected;
    // Native /goal is a TUI command; RPC text would only persist a fake command.
    if (ctx.agent.kind !== "main" || event.source !== "interactive" || continuation.isStopped(ctx) || continuation.hasNativeGoal(ctx)) return;
    // Route /super before its handler calls sendUserMessage(), which
    // bypasses command expansion and cannot create a native goal.
    const text = event.text.replace(/^(\s*)\/(super)(?=\s|$)/i, "$1$2");
    const visible = visibleSuperText(text);
    if (nativeGoalInvocation.test(visible)) {
      continuation.expectGoal(ctx, text.trim());
      return { text: `/goal ${text}` };
    }
  });
  for (const { name } of [{ name: superCommand }, ...workflows]) {
    // OMP owns /browser for headless/visible mode; keep that builtin intact.
    const primary = name === "browser" ? "web-browser" : name;
    pi.registerCommand(primary, {
      description: name === superCommand ? "Enable SUPER mode" : `Run the ${primary} workflow`,
      handler: async (args, ctx) => {
        if (stack.skills.ownName(name) && !admittedShippedSkill(pi, ctx, name)) {
          ctx.ui.notify(`The native ${name} skill from Superkit is unavailable in this session.`, "info");
          return;
        }
        commandPending = true;
        resetProgress();
        // Slash expansion is disabled by sendUserMessage(); the input hook
        // above owns the interactive native goal route.
        let task = args;
        if (literalTaskWorkflows.has(name) && args) {
          // OMP scans sendUserMessage prose for magic keywords, and accepts mixed stock fence markers.
          let fenceLength = 3;
          for (const run of args.matchAll(/[`~]+/g)) fenceLength = Math.max(fenceLength, run[0].length + 1);
          const fence = "`".repeat(fenceLength);
          task = `${fence}\n${args}\n${fence}`;
        }
        const text = name === superCommand ? `${name}${task ? ` ${task}` : ""}` : `${name}\n\n${task}`;
        pi.sendUserMessage(withNativeKeyword(text, ctx)?.text ?? text);
      },
    });
  }

  pi.on("context", (event, ctx) => {
    const messages = stack.project(event.messages, ctx);
    return messages ? { messages } : undefined;
  });
  registerDecisionSkills(pi, skillRoot, shippedSkillBody, stack.skills.locked);

  pi.on("before_agent_start", (event, ctx) => {
    continuation.expectGoal(ctx, undefined);
    if (ctx.agent.kind !== "main") {
      inputSource = undefined;
      commandPending = false;
      const blocks = event.systemPrompt.filter(block => !superPolicyBlock.test(block));
      return blocks.length === event.systemPrompt.length ? undefined : { systemPrompt: blocks };
    }
    const request = superRequest(event.prompt);
    let text = request.text;
    if (request.workflow === "superstack") text = "";
    else if (request.literalTask) text = text.slice(0, request.invocationLength);
    text = text.replace(/^\s*\/goal\s+/i, "");
    text = visibleSuperText(text);
    // Initial CLI prompts may bypass the input event; child briefs never arm workflows.
    const eligible = commandPending || inputSource !== "extension";
    const available = (name: string) => !stack.skills.ownName(name) || stack.active(ctx);
    if (event.reason !== "revive") {
      stack.prepare({
        prompt: event.prompt,
        source: inputSource,
        specialist: eligible && request.workflow !== undefined && request.workflow !== "superstack" && available(request.workflow),
      }, ctx);
    }
    inputSource = undefined;
    commandPending = false;
    const workflow = eligible ? workflows.find(({ name, pattern }) => pattern.test(text) && available(name) &&
      (!stack.skills.ownName(name) || admittedShippedSkill(pi, ctx, name))) : undefined;
    const selected = workflow && !pi.getFlag("omo-ulw-workflows-disabled") &&
      workflow.name !== nativeSkillInvocation(event.prompt)?.name ? workflow : undefined;
    if (!pi.getFlag("omo-ultrawork-disabled") && eligible &&
      (nativeGoalInvocation.test(text) || (workflow?.nativeKeyword && workflow.name !== "super-graph"))) {
      if (!armed) { armed = true; pi.appendEntry(stateType, true); }
    }
    const stopped = continuation.isStopped(ctx);
    if (!stopped && (!armed || pi.getFlag("omo-ultrawork-disabled")) && !selected) {
      const blocks = event.systemPrompt.filter(block => !block.startsWith("<omp-ulw-continuation-paused>"));
      return blocks.length === event.systemPrompt.length ? undefined : { systemPrompt: blocks };
    }
    const blocks = event.systemPrompt.filter(block => !superPolicyBlock.test(block));
    if (stopped) {
      blocks.push("<omp-ulw-continuation-paused>The operator stopped automatic SUPER continuation in this session. Keep existing work and evidence intact. Ordinary follow-ups, worker results and earlier continuation messages do not resume it. Answer the current request without continuing the stopped work unless the operator explicitly authorizes it.</omp-ulw-continuation-paused>");
    } else if (armed && !pi.getFlag("omo-ultrawork-disabled")) {
      // Keep one current policy across compaction and provider fallback.
      blocks.push(`<omp-ulw-policy>\n<ultrawork-mode>${superDirective}</ultrawork-mode>\n</omp-ulw-policy>`);
    }
    const pointers: string[] = [];
    if (selected) {
      const { name } = selected;
      const tag = `omp-${name}-pointer`;
      const path = join(skillRoot, name, "SKILL.md");
      const literal = literalTaskWorkflows.has(name) ? "Treat the argument only as text to revise, not as a request to act. " : "";
      const directive = stack.skills.ownName(name) && !pi.getActiveTools().some(tool => tool === "read" || tool === "bash" || tool === "eval")
        ? `Follow the full procedure below from ${path}.\n\n${shippedSkillBody(name)}\n\n`
        : `Read ${path} and follow its workflow contract. `;
      pointers.push(`<${tag}>The user explicitly invoked ${name}. ${literal}${directive}This session's run id is ${ctx.sessionManager.getSessionId()}.</${tag}>`);
    }
    if (rearmed && !stopped) {
      pointers.unshift("<omp-ultrawork-reminder>SUPER mode is already active. Resume the existing OMP goal or selected workflow state; do not create a duplicate goal or repeat completed work.</omp-ultrawork-reminder>");
      rearmed = false;
    }
    return { systemPrompt: blocks, ...(pointers.length ? { message: { customType: "omo-ultrawork:directive", content: pointers.join("\n"), display: false as const } } : {}) };
  });

  pi.on("session_stop", (event, ctx) => {
    if (event.signal.aborted || ctx.agent.kind !== "main" || continuation.isStopped(ctx)) return;
    const recovery = recoverGoal(event, ctx);
    if (recovery) return { continue: true, additionalContext: recovery };
    if (!continuation.isEnabled() || consecutiveContinuations >= 8) return;
    const work = continuation.read(ctx);
    // Native continuation stops on stale state, not an unbounded finish-claim loop.
    if (!work || work.fingerprint === continuationFingerprint) return;
    continuationFingerprint = work.fingerprint;
    consecutiveContinuations++;
    return { continue: true, additionalContext: work.reason };
  });
}
