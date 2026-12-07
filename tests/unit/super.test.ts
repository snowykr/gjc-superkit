import { describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { registerSuper, superRequest, visibleSuperText } from "../../src/workflows/super";
import type { SuperApi, SuperContext, SuperSessionEntry } from "../../src/workflows/super";

type Handler = (event: never, ctx: SuperContext) => unknown;
interface Prepared { systemPrompt: string[]; message?: { content: string; display: boolean } }
interface Continued { continue: boolean; additionalContext: string }
class Host {
  handlers = new Map<string, Handler[]>();
  flags = new Map<string, boolean>();
  entries: SuperSessionEntry[] = [];
  branch: SuperSessionEntry[] | undefined;
  sessionId = "test-session";
  notices: string[] = [];
  warnings: string[] = [];
  commands = new Map<string, (args: string, ctx: SuperContext) => Promise<void>>();
  skillCommands: ReturnType<SuperApi["getCommands"]> = [];
  submitted: string | undefined;
  asides: Parameters<NonNullable<SuperApi["sendGuardedMessage"]>>[0][] = [];
  admissions: Array<() => boolean> = [];
  context: SuperContext;
  constructor(cwd = ".", loadRecoveryHost?: Parameters<typeof registerSuper>[2]) {
    this.context = {
      cwd, agent: { kind: "main" },
      sessionManager: { getSessionId: () => this.sessionId, getBranch: () => this.branch ?? this.entries, getEntries: () => this.entries },
      ui: { notify: (message, level) => { (level === "warning" ? this.warnings : this.notices).push(message); } },
    };
    const api: SuperApi = {
      registerCommand: (name, options) => { this.commands.set(name, options.handler); },
      getCommands: () => this.skillCommands,
      getActiveTools: () => [],
      sendUserMessage: content => { this.submitted = content; },
      sendGuardedMessage: async (message, admit) => {
        this.asides.push(message);
        this.admissions.push(admit);
        return true;
      },
      registerFlag: (name, options) => { this.flags.set(name, options.default); },
      getFlag: name => this.flags.get(name),
      appendEntry: (customType, data) => { this.entries.push({ type: "custom", customType, data }); },
      on: (event, handler) => { this.handlers.set(event, [...(this.handlers.get(event) ?? []), handler as Handler]); },
    };
    registerSuper(api, undefined, loadRecoveryHost);
  }
  emit(event: string, payload: unknown = {}): unknown {
    let result: unknown;
    for (const handler of this.handlers.get(event) ?? []) {
      result = handler(payload as never, this.context) ?? result;
    }
    return result;
  }
  async command(name: string, args = ""): Promise<void> {
    const handler = this.commands.get(name);
    if (!handler) throw new Error(`Command not registered: ${name}`);
    await handler(args, this.context);
  }
  prepare(prompt: string, source: "interactive" | "rpc" | "extension" = "interactive", systemPrompt = ["host", "project rules"]): Prepared | undefined {
    const inputResult = this.emit("input", { text: prompt, source }) as { text?: string } | undefined;
    return this.emit("before_agent_start", { prompt: inputResult?.text ?? prompt, systemPrompt }) as Prepared | undefined;
  }
}

const skillDirectory = (name: string) => fileURLToPath(new URL(`../../skills/${name}`, import.meta.url));
// Git may check SKILL.md out with CRLF (core.autocrlf); tests build their own LF and CRLF envelopes.
const skillBody = (name: string) => readFileSync(join(skillDirectory(name), "SKILL.md"), "utf8").replaceAll("\r\n", "\n").replace(/^---\n[\s\S]*?\n---\n/, "").trim();
const expandedSkill = (name: string, args: string, directory = skillDirectory(name)) =>
  `[IMPORTANT: User invoked the "${name}" skill; follow its instructions. Full skill below.]\n\n${skillBody(name)}\n\n---\n\n[Skill directory: ${directory}]\nResolve relative paths in this skill against this directory.${args ? `\n\nUser: ${args}` : ""}`;

describe("Native SUPER session behavior", () => {
  function activeGoalHost() {
    const host = new Host();
    host.context.sessionModes = {
      getState: () => ({ goal: { status: "active", objective: "Finish both parts" } }),
      set: async () => ({ ok: false, code: "unexpected", message: "Recovery must not change the goal state." }),
    };
    return host;
  }

  const finalReply = { role: "assistant", stopReason: "stop", content: [{ type: "text", text: "The goal is unfinished." }] };
  const nativeAdmission = (timestamp: number) =>
    ({ role: "custom", customType: "goal-continuation", attribution: "agent", display: false, timestamp });
  const toolResult = (id: string, text: string) =>
    ({ role: "toolResult", toolName: "read", toolCallId: id, isError: false, content: [{ type: "text", text }] });

  function endTurn(host: Host, messages: readonly Record<string, unknown>[], recovering = false) {
    const result = host.emit("session_stop", {
      messages, stop_hook_active: recovering, signal: new AbortController().signal,
    });
    if (typeof result === "object" && result !== null && "continue" in result && result.continue === true &&
      "additionalContext" in result && typeof result.additionalContext === "string") return result.additionalContext;
  }

  test("a tool-free native goal turn queues recovery without looping on a second tool-free reply", () => {
    const host = activeGoalHost();
    const oldResult = toolResult("old", "Earlier proof");
    const ordinary = { role: "user", attribution: "user", timestamp: 1 };
    host.emit("agent_start");
    host.emit("message_start", { message: ordinary });
    expect(endTurn(host, [ordinary, finalReply])).toBeUndefined();

    const admission = nativeAdmission(2);
    host.emit("agent_start");
    host.emit("message_start", { message: admission });
    const context = endTurn(host, [oldResult, admission, finalReply]);
    expect(context).toBeDefined();
    const recovery = { ...nativeAdmission(3), customType: "session-stop-continuation", content: context };
    host.emit("agent_start");
    host.emit("message_start", { message: recovery });
    expect(endTurn(host, [admission, finalReply, recovery, finalReply], true)).toBeUndefined();
  });

  test("only the repeated native trace needs a recovery, not new tool results", () => {
    const host = activeGoalHost();
    const settle = (timestamp: number, finding: string) => {
      const admission = nativeAdmission(timestamp);
      const id = `call-${timestamp}`;
      const lookup = { role: "assistant", content: [{ type: "toolCall", id, name: "read", arguments: { path: "handoff.md" } }] };
      host.emit("agent_start");
      host.emit("message_start", { message: admission });
      return endTurn(host, [admission, lookup, toolResult(id, finding), finalReply]);
    };
    expect(settle(1, "Needs verification")).toBeUndefined();
    expect(settle(2, "Verified")).toBeUndefined();
    expect(settle(3, "Verified")).toBeDefined();
  });

  async function asyncGoalHost() {
    let enabled = true;
    let terminalInput: ((data: string) => undefined) | undefined;
    let stamp = 100;
    const host = new Host(".", () => ({ enabled: () => enabled, submitsInput: data => data === "\r" }));
    const modes = {
      goal: { status: "active" as const, objective: "super finish both parts" },
      plan: { status: "inactive" as const },
      loop: { status: "inactive" as const },
    };
    const jobs = { running: [{}], delivery: { queued: 0, delivering: false, pendingJobIds: [] } };
    host.context.mode = "tui";
    host.context.isIdle = () => true;
    host.context.hasPendingMessages = () => false;
    host.context.ui.getEditorText = () => "";
    host.context.ui.onTerminalInput = handler => {
      terminalInput = handler;
      return () => { terminalInput = undefined; };
    };
    host.context.getAsyncJobSnapshot = () => jobs;
    const modeApi: NonNullable<SuperContext["sessionModes"]> = {
      getState: () => modes,
      set: async () => ({ ok: false, code: "busy", message: "The open run still owns this goal." }),
    };
    host.context.sessionModes = modeApi;
    const restore = async () => { await host.emit("session_start"); };
    await restore();
    const start = (id: string) => {
      host.context.sessionModes = undefined; // The goal does not exist until native command handling.
      host.emit("input", { text: modes.goal.objective, source: "interactive" });
      host.context.sessionModes = modeApi;
      host.emit("goal_updated", { goal: { id, ...modes.goal } });
      host.emit("before_agent_start", { prompt: modes.goal.objective, systemPrompt: [] });
    };
    const saveTodos = (status: string) => host.entries.push({
      type: "custom", customType: "user_todo_edit", data: { phases: [{ tasks: [{ status }] }] },
    });
    const begin = () => host.emit("agent_start");
    const finish = (currentTools: readonly Record<string, unknown>[] = [], awaitingAsyncWork = true,
      earlier: readonly Record<string, unknown>[] = []) => {
      const reply = { ...finalReply, timestamp: ++stamp };
      for (const message of [...currentTools, reply]) host.emit("message_end", { message });
      host.emit("agent_end", { messages: [...earlier, ...currentTools, reply], awaitingAsyncWork });
    };
    const stop = (currentTools?: readonly Record<string, unknown>[], awaitingAsyncWork?: boolean) => {
      begin();
      finish(currentTools, awaitingAsyncWork);
    };
    const submitInTerminal = (text: string) => {
      host.context.ui.getEditorText = () => text;
      terminalInput?.("\r");
      host.context.ui.getEditorText = () => "";
    };
    const recoveryMessage = () => ({ role: "custom", ...host.asides.at(-1) });
    return { host, restore, start, saveTodos, stop, modes, jobs, begin, finish, submitInTerminal, recoveryMessage,
      setEnabled: (value: boolean) => { enabled = value; } };
  }

  test("one background recovery per owned goal, including a replay of its delivered journal entry", async () => {
    const { host, start, saveTodos, stop, modes } = await asyncGoalHost();
    start("goal-A");
    saveTodos("pending");
    stop();
    stop();
    expect(host.asides.map(entry => entry.details.goalId)).toEqual(["goal-A"]);
    host.entries.push(
      { type: "mode_change", mode: "goal", data: { goal: { id: "goal-A", ...modes.goal } } },
      { type: "custom_message", ...host.asides[0] },
    );
    host.emit("goal_updated", { goal: null });
    start("goal-B");
    saveTodos("pending");
    stop();
    expect(host.asides.map(entry => entry.details.goalId)).toEqual(["goal-A", "goal-B"]);
    const reopened = await asyncGoalHost();
    reopened.host.entries = host.entries.slice(0, host.entries.findIndex(entry => (entry.data as { goalId?: string } | undefined)?.goalId === "goal-B"));
    await reopened.restore();
    reopened.stop();
    expect(reopened.host.asides).toEqual([]);
  });

  test("background recovery leaves explicit waiting, pending input, settled TODOs and stopped goals alone", async () => {
    const { host, start, saveTodos, stop, jobs, setEnabled } = await asyncGoalHost();
    start("goal-A");
    saveTodos("completed");
    stop();
    saveTodos("pending");
    stop([{ ...toolResult("wait", "Waiting for the job."), toolName: "wait" }]);
    host.context.ui.getEditorText = () => "operator draft";
    stop();
    host.context.ui.getEditorText = () => "";
    jobs.delivery.queued = 1;
    stop();
    jobs.delivery.queued = 0;
    stop([finalReply], false);
    host.flags.set("omo-ulw-continuation-disabled", true);
    stop();
    host.flags.set("omo-ulw-continuation-disabled", false);
    setEnabled(false);
    stop();
    setEnabled(true);
    await host.command("stop-continuation");
    stop();
    expect(host.asides).toEqual([]);
  });

  test("background recovery inherits the current checklist and ignores old or rejected waits", async () => {
    const earlier = { ...toolResult("old-wait", "Previous wait."), toolName: "wait" };
    const rejected = { ...toolResult("rejected-wait", "Wait not admitted."), toolName: "wait", isError: true };
    for (const scenario of [{ current: [], earlier: [earlier] }, { current: [rejected], earlier: [] }]) {
      const { host, start, saveTodos, begin, finish } = await asyncGoalHost();
      saveTodos("pending");
      start("goal-A");
      begin();
      finish(scenario.current, true, scenario.earlier);
      expect(host.asides.map(entry => entry.details.goalId)).toEqual(["goal-A"]);
    }
  });

  test("a submitted stop prevents recovery even before the command handler runs", async () => {
    const { host, start, saveTodos, begin, finish, submitInTerminal } = await asyncGoalHost();
    start("goal-A");
    saveTodos("pending");
    begin();
    submitInTerminal("/stop-continuation");
    finish();
    expect(host.asides).toEqual([]);
  });

  test("native admission rejects a recovery invalidated after context preparation", async () => {
    for (const command of ["/stop-continuation", "/superstack"]) {
      const { host, start, saveTodos, stop, recoveryMessage, submitInTerminal } = await asyncGoalHost();
      start("goal-A");
      saveTodos("pending");
      stop();
      const wake = recoveryMessage();
      const admit = host.admissions[0];
      expect(admit()).toBe(true);
      expect(host.emit("context", { messages: [wake] })).toBeUndefined();
      submitInTerminal(command);
      expect(admit()).toBe(false);
      const job = { role: "custom", customType: "async-result", content: "Native result." };
      expect(host.emit("context", { messages: [wake, job] })).toEqual({ messages: [job] });
    }
  });

  test("activation and model changes retain the single shipped SUPER policy", () => {
    const body = readFileSync(new URL("../../skills/super/SKILL.md", import.meta.url), "utf8").split("<ultrawork-mode>")[1].split("</ultrawork-mode>")[0];
    for (const id of ["gpt-6-astra", "claude-opus-5", undefined]) {
      const host = new Host();
      host.context.model = id === undefined ? undefined : { id };
      expect(host.prepare("super perform the assigned task")!.systemPrompt[2]).toBe(`<omp-ulw-policy>\n<ultrawork-mode>${body}</ultrawork-mode>\n</omp-ulw-policy>`);
      host.context.model = { id: "gpt-6-astra" };
      expect(host.prepare("continue")!.systemPrompt[2]).toBe(`<omp-ulw-policy>\n<ultrawork-mode>${body}</ultrawork-mode>\n</omp-ulw-policy>`);
    }
  });
  test("registered SUPER commands select their workflow and native mode", async () => {
    for (const [name, keyword] of [
      ["super", ""], ["super-plan", "ultrathink"], ["super-loop", "orchestrate"],
      ["super-run", "orchestrate"], ["super-research", "workflowz"], ["super-graph", "workflowz"],
    ]) {
      const host = new Host();
      await host.command(name, "the requested task");
      const text = keyword ? `${name} ${keyword}\n\nthe requested task` : `${name} the requested task`;
      expect(host.submitted).toBe(text);
      const result = host.prepare(text, "extension");
      expect(result?.systemPrompt.some(block => block.startsWith("<omp-ulw-policy>"))).toBe(name !== "super-graph");
      if (keyword) {
        expect(superRequest(text).workflow).toBe(name);
        expect(result?.message?.content).toContain(`<omp-${name}-pointer>`);
        expect(result?.message?.content).toContain(join(skillDirectory(name), "SKILL.md"));
      } else {
        expect(result?.message).toBeUndefined();
      }
    }
  });

  test("native workflow defaults are idempotent and preserve explicit native choices", () => {
    for (const [text, connected] of [
      ["/super-plan", "/super-plan ultrathink"],
      ["super-plan task", "super-plan ultrathink task"],
      ["super-loop task", "super-loop orchestrate task"],
      ["super-run task", "super-run orchestrate task"],
      ["super-research task", "super-research workflowz task"],
      ["super-graph task", "super-graph workflowz task"],
      ["/super-research ```\nsource", "/super-research workflowz ```\nsource"],
      ["/super-run workflowz task", "/super-run workflowz task"],
      ["/super-run use workflowz.", "/super-run use workflowz."],
      ["/super-run use workflowz.ts", "/super-run orchestrate use workflowz.ts"],
      ["/super-plan jevify task", "/super-plan jevify task"],
      ["/super-loop don't use orchestrate", "/super-loop don't use orchestrate"],
    ]) {
      const host = new Host();
      for (const source of ["interactive", "rpc"]) {
        expect(host.emit("input", { text, source })).toEqual({ text: connected });
        expect(host.emit("input", { text: connected, source })).toEqual({ text: connected });
      }
    }
  });

  test("native workflow defaults do not activate from references, child briefs or disabled workflows", () => {
    for (const text of ["Explain super-plan", "`super-plan`", "> super-plan task", "super-plan.md", "[REPORT] super-plan", "super-plan계열 설명", "/skill:super-plan"]) {
      const host = new Host();
      expect(host.emit("input", { text, source: "rpc" })).toBeUndefined();
    }
    for (const text of ["Explain /super-plan", "`/super-plan`", "> super-plan task", "super-plan.md", "/super-plan/notes.md", "super-plan./notes.md", "super-planner task", "super-plan계열 설명"]) {
      expect(new Host().prepare(text, "rpc")).toBeUndefined();
    }
    const host = new Host();
    expect(host.emit("input", { text: "super-plan task", source: "extension" })).toBeUndefined();
    host.context.agent.kind = "sub";
    expect(host.emit("input", { text: "super-plan task", source: "rpc" })).toBeUndefined();
    host.context.agent.kind = "main";
    host.flags.set("omo-ulw-workflows-disabled", true);
    expect(host.emit("input", { text: "/super-plan task", source: "rpc" })).toBeUndefined();
  });

  test("direct SUPER input enters native goal mode while workflow-specific commands keep their durable loop", () => {
    const host = new Host();
    for (const text of ["super ship the fix", "/super ship the fix", "/SUPER 사진에서 셰이더 후보를 좁혀줘.", "/super"]) {
      const result = host.emit("input", { text, source: "interactive" });
      expect(result).toEqual({ text: `/goal ${text.replace(/^\//, "")}` });
    }
    expect(host.prepare("super ship the fix")?.systemPrompt.some(block => block.startsWith("<omp-ulw-policy>"))).toBe(true);

    for (const text of ["Explain `/super`", "Explain /super", "What does /super-plan do?", "Read /super/notes.md", "Explain super", "Please use super-loop for this task"]) {
      expect(host.emit("input", { text, source: "interactive" })).toBeUndefined();
    }
    for (const source of ["rpc", "extension"]) {
      for (const text of ["super ship the fix", "/super ship the fix"]) {
        expect(host.emit("input", { text, source })).toBeUndefined();
      }
    }
    for (const [status, enabled] of [["active", true], ["paused", false], ["budget-limited", false]]) {
      host.emit("goal_updated", { goal: { status }, state: { enabled } });
      expect(host.emit("input", { text: "super continue the existing goal", source: "interactive" })).toBeUndefined();
      expect(host.emit("input", { text: "/super continue the existing goal", source: "interactive" })).toBeUndefined();
    }
    for (const status of ["complete", "dropped", undefined]) {
      host.emit("goal_updated", { goal: status ? { status } : null, state: { enabled: false } });
      expect(host.emit("input", { text: "super start the next goal", source: "interactive" })).toEqual({ text: "/goal super start the next goal" });
    }
    expect(host.emit("input", { text: "super-loop continue the ledger", source: "interactive" })).toEqual({ text: "super-loop orchestrate continue the ledger" });
  });

  test("explicit specialised invocations never create a competing plain goal, including with pointers disabled", () => {
    for (const disabled of [false, true]) {
      for (const text of ["/super-loop the task", "super-plan the task", "/super-run the task", "super-research the task", "super-graph the task"]) {
        const host = new Host();
        host.flags.set("omo-ulw-workflows-disabled", disabled);
        const result = host.emit("input", { text, source: "interactive" }) as { text: string } | undefined;
        expect(result?.text.startsWith("/goal ") ?? false).toBe(false);
        if (disabled) expect(result).toBeUndefined();
        else expect(host.prepare(text)?.message?.content).toContain("-pointer>");
      }
    }
  });
  test("legacy prompt blocks remain inert and are replaced on session resume", () => {
    for (const prefix of ["omo", "omp"]) {
      const host = new Host();
      for (const tag of [`${prefix}-ulw-loop-pointer`, `${prefix}-ultrawork-reminder`]) {
        expect(host.prepare(`<${tag}>super-loop resume</${tag}>`)).toBeUndefined();
      }
      host.entries = [{ type: "custom", customType: "omo-ultrawork:state", data: true }];
      host.emit("session_start");
      const blocks = ["host", `<${prefix}-ulw-policy>old directive</${prefix}-ulw-policy>`];
      const prepared = host.prepare("continue", "rpc", blocks)!;
      expect(prepared.systemPrompt).toHaveLength(2);
      expect(prepared.systemPrompt[1].startsWith("<omp-ulw-policy>")).toBe(true);
      expect(prepared.systemPrompt[1]).not.toContain("old directive");
      host.context.agent.kind = "sub";
      expect(host.prepare("continue", "rpc", blocks)).toEqual({ systemPrompt: ["host"] });
    }
  });
  test("quoted keywords, pointer blocks, skill-name-only commands and extension input cannot arm SUPER", () => {
    const host = new Host();
    for (const text of ["ordinary task", "/skill:super-plan", "`super`", "``super``", "```js\nsuper\n```", "~~~\nsuper\n~~~", "```\nsuper", "<omp-super-loop-pointer>super-loop</omp-super-loop-pointer>", "<ultrawork-mode>super</ultrawork-mode>"]) {
      expect(host.prepare(text)).toBeUndefined();
    }
    expect(host.prepare("super build this", "extension")).toBeUndefined();
    expect(host.entries).toHaveLength(0);
    expect(visibleSuperText("```\nsuper\n```\nsuper outside")).toContain("super outside");
  });

  test("non-SUPER skill commands emit installed pointers without arming SUPER or leaking into children", async () => {
    expect(new Host().commands.has("computer")).toBe(false);
    for (const name of ["browser", "debugging", "review-work", "eval-integrity", "visual-qa", "visualize", "frontend", "data-scientist", "unslop", "reflection"]) {
      const host = new Host();
      expect(host.commands.has("browser")).toBe(false);
      if (name === "unslop") {
        host.skillCommands = [{ source: "skill", name: `skill:${name}`, path: join(skillDirectory(name), "SKILL.md") }];
        await host.command("superstack");
      }
      const command = name === "browser" ? "web-browser" : name;
      await host.commands.get(command)!("the assigned workflow", host.context);
      const prepared = host.prepare(host.submitted!, "extension")!;
      expect(prepared.systemPrompt).toEqual(["host", "project rules"]);
      expect(prepared.message?.content).toContain(`<omp-${name}-pointer>`);
      expect(existsSync(new URL(`../../skills/${name}/SKILL.md`, import.meta.url))).toBe(true);
      expect(host.entries.some(entry => entry.type === "custom" && entry.customType === "omo-ultrawork:state")).toBe(false);
      for (const text of ["`/" + name + "`", "open /" + name + "/SKILL.md", "Do not run /" + name, "[REPORT] /" + name]) expect(new Host().prepare(text)).toBeUndefined();
      expect(new Host().prepare(`/skill:${name} do the task`)).toBeUndefined();
      const child = new Host();
      child.context.agent.kind = "sub";
      expect(child.prepare(`/${name} the scoped work`)).toBeUndefined();
    }
  });

  test("native expanded skills activate only from user arguments, never their bodies", () => {
    for (const name of ["review-work", "super", "super-plan", "super-run", "super-loop", "super-research", "super-graph"]) {
      for (const args of ["", "inspect the contract", "super fix this", "inspect first\nsuper fix this", "super-plan plan this", "Explain `super-plan`", "Do not use super; inspect this", "super-graph do this"]) {
        const expanded = expandedSkill(name, args);
        const slash = `/skill:${name} ${args}`;
        for (const prompt of [expanded, expanded.replaceAll("\n", "\r\n"), slash]) {
          expect(superRequest(prompt)).toEqual({ text: args.replaceAll("\n", prompt.includes("\r\n") ? "\r\n" : "\n"), workflow: name, invocationLength: 0 });
          const host = new Host();
          const prepared = host.emit("before_agent_start", { prompt, systemPrompt: ["host"] }) as Prepared | undefined;
          const armed = args.startsWith("super ") || args.startsWith("super-plan ");
          expect(prepared?.systemPrompt.some(block => block.startsWith("<omp-ulw-policy>")) ?? false).toBe(armed);
          expect(host.entries).toHaveLength(armed ? 1 : 0);
          expect(prepared?.message?.content.includes("<omp-super-plan-pointer>") ?? false).toBe(args.startsWith("super-plan") && (prompt === slash || name !== "super-plan"));
          expect(prepared?.message?.content.includes("<omp-super-graph-pointer>") ?? false).toBe(args.startsWith("super-graph") && (prompt === slash || name !== "super-graph"));
          expect(host.prepare("continue")?.systemPrompt.some(block => block.startsWith("<omp-ulw-policy>")) ?? false).toBe(armed);
          expect(new Host().prepare(prompt, "extension")).toBeUndefined();
          const child = new Host();
          child.context.agent.kind = "sub";
          expect(child.prepare(prompt)).toBeUndefined();
        }
      }
    }
  });

  test("retired skill IDs are not remapped in saved native skill messages", () => {
    const host = new Host();
    const name = "ulw-plan";
    const directory = skillDirectory(name);
    const args = "Read this saved plan.";
    const text = `[IMPORTANT: User invoked the "${name}" skill; follow its instructions. Full skill below.]\n\nSaved plan instructions.\n\n---\n\n[Skill directory: ${directory}]\nResolve relative paths in this skill against this directory.\n\nUser: ${args}`;
    const message = { role: "custom", customType: "skill-prompt", attribution: "user",
      details: { name, path: join(directory, "SKILL.md"), args },
      content: [{ type: "text", text }, { type: "image", data: "image-bytes", mimeType: "image/png" }] };
    expect(superRequest(text)).toEqual({ text: args, workflow: name, invocationLength: 0 });
    expect(host.prepare(text, "rpc")).toBeUndefined();
    expect(host.emit("context", { messages: [message] })).toBeUndefined();
  });

  test("references, prohibitions and relayed text do not arm or emit workflow pointers", () => {
    for (const text of [
      "Explain super", "Explain /super", "What does /super-plan do?", "Please use super-loop for this task",
      "check doc/ulw/notes.md, then super the fix", "Do not use tmux, but /super the fix", "don't run the old one; super the new one", "> old super-plan\n/super fix it",
      "super-plan.md", "super.md", "branch fix/super-plan-gate", "super-graph-runner", "super-research_v2", "super-run/ledger.jsonl", "read C:\\super-plan\\notes.md",
      "Do not use super; fix this normally", "Don't load super-graph or super-research", "never run super-loop or any skill here",
      "> super-plan the old task", "[REPORT] worker mentioned super-loop", "[worker -> parent] super-research", "Worker (abc), parent: super-loop",
      'Explain "super-plan"', "Explain \u201Csuper-loop\u201D", "see https://example.com/search?q=super&page=2", "https://example.com/super-plan",
    ]) {
      const host = new Host();
      expect({ text, prepared: host.prepare(text) }).toEqual({ text, prepared: undefined });
      expect(host.entries).toHaveLength(0);
      expect(host.emit("before_agent_start", { prompt: text, systemPrompt: ["host"] })).toBeUndefined();
    }
  });

  test("leading SUPER invocations activate while references and contrast clauses remain arguments", () => {
    for (const text of ["super-loop fix it", "SUPER: fix it", "super-plan.", "/super check doc/ulw/notes.md", "/super Do not use tmux, but fix it", "  /super-loop fix this", "\nSUPER fix this"]) {
      expect(new Host().prepare(text)?.systemPrompt.some(block => block.startsWith("<omp-ulw-policy>"))).toBe(true);
    }
    const graph = new Host();
    const prepared = graph.prepare('/super-graph plan the migration of `<skill name="super-graph">`');
    expect(prepared?.message?.content).toContain("<omp-super-graph-pointer>");
    expect(prepared?.systemPrompt).toEqual(["host", "project rules"]);
    expect(graph.entries).toHaveLength(0);
  });

  test("arms once, preserves host blocks, deduplicates policy and survives compaction/resume without leaking to another session", () => {
    const host = new Host();
    const first = host.prepare("SUPER implement the task")!;
    const body = readFileSync(new URL("../../skills/super/SKILL.md", import.meta.url), "utf8").split("<ultrawork-mode>")[1].split("</ultrawork-mode>")[0];
    expect(first.systemPrompt.slice(0, 2)).toEqual(["host", "project rules"]);
    expect(first.systemPrompt[2]).toBe(`<omp-ulw-policy>\n<ultrawork-mode>${body}</ultrawork-mode>\n</omp-ulw-policy>`);
    expect(host.prepare("continue", "rpc", first.systemPrompt)?.systemPrompt).toEqual(first.systemPrompt);
    expect(host.prepare("super keep going")?.systemPrompt).toEqual(first.systemPrompt);
    expect(host.entries).toHaveLength(1);
    host.emit("session_compact");
    expect(host.prepare("continue")?.message?.display).toBe(false);
    expect(host.prepare("continue")?.message).toBeUndefined();
    const resumed = new Host();
    resumed.entries = [...host.entries];
    resumed.emit("session_start");
    expect(resumed.prepare("continue")?.systemPrompt).toEqual(first.systemPrompt);
    resumed.entries = [];
    resumed.emit("session_switch");
    expect(resumed.prepare("continue")).toBeUndefined();
  });

  test("initial CLI prompts arm while child briefs never arm doctrine or specialised pointers", async () => {
    const cli = new Host();
    expect(cli.emit("before_agent_start", { prompt: "super task", systemPrompt: ["host"] })).toBeDefined();
    const child = new Host();
    child.context.agent.kind = "sub";
    for (const prompt of ["SUPER: implement only your assigned unit", "super-plan", "super-research", "super-graph", "super-loop", "super-run"]) {
      expect(child.prepare(prompt)).toBeUndefined();
      expect(child.emit("before_agent_start", { prompt, systemPrompt: ["host"] })).toBeUndefined();
    }
    await child.command("super-loop", "the assigned unit");
    expect(child.prepare(child.submitted!, "extension")).toBeUndefined();
    expect(child.entries).toHaveLength(0);
    child.entries = [...cli.entries];
    child.emit("session_start");
    child.emit("session_compact");
    expect(child.prepare("continue")).toBeUndefined();
    expect(child.prepare("SUPER: scoped unit", "rpc", ["host", "<omp-ulw-policy>inherited root rules</omp-ulw-policy>"])).toEqual({ systemPrompt: ["host"] });
    expect(child.emit("session_stop", { signal: new AbortController().signal })).toBeUndefined();
  });

  test("retired ULW names cannot register commands, arm SUPER, select a workflow or inject keywords", () => {
    const host = new Host();
    for (const name of ["ulw", "ultrawork", "ulw-plan", "ulw-loop", "ulw-execute", "ulw-research", "mass-ulw",
      "ULTRAWORK", "ulw plan", "ulwplan", "ulw loop", "ulwloop", "ulw execute", "ulwexecute", "ulw research",
      "ulwresearch", "mass ulw", "massulw", "ulw mass", "ulwmass", "mulw", "meth", "mass ulw research", "methresearch"]) {
      expect(host.commands.has(name)).toBe(false);
      for (const text of [`${name} a task`, `/${name} a task`]) {
        for (const source of ["interactive", "rpc"] as const) {
          expect(host.emit("input", { text, source })).toBeUndefined();
          expect(host.prepare(text, source)).toBeUndefined();
        }
        expect(superRequest(text)).toEqual({ text, workflow: undefined, invocationLength: 0 });
      }
    }
    expect(host.entries).toHaveLength(0);
  });

  test("disable flags preserve ordinary host behavior", () => {
    const host = new Host();
    host.flags.set("omo-ultrawork-disabled", true);
    host.flags.set("omo-ulw-workflows-disabled", true);
    expect(host.prepare("super-loop task")).toBeUndefined();
    expect(host.entries).toHaveLength(0);
  });
});

describe("Superstack routing boundaries", () => {
  const marker = "<omp-superstack-policy>";
  const ordinaryBlocks = ["host", "project rules"];
  const wire = (host: Host, messages: readonly Record<string, unknown>[] = []) =>
    (host.emit("context", { messages: [...messages] }) as { messages: Record<string, unknown>[] } | undefined)?.messages ?? messages;
  const active = (host: Host, prompt: string, source: "rpc" | "extension" = "rpc") => {
    const prepared = host.prepare(prompt, source);
    return JSON.stringify([prepared, wire(host, [{ role: "user", content: prompt }])]).includes(marker);
  };

  test.each([
    'What does "/superstack" do?',
    "`superstack fix it`",
    "> /superstack fix it",
    "```text\n/superstack fix it\n```",
    "superstack/SKILL.md",
    "superstack.md",
    "/superstack-other fix it",
    "[Worker -> Main] /superstack fix it",
    "/skill:superstack Explain the probe.",
  ])("does not persist a quoted, referenced, or unadmitted invocation: %s", prompt => {
    const host = new Host();
    expect(active(host, prompt)).toBe(false);
    expect(active(host, "Continue the probe.")).toBe(false);
  });

  test.each([false, true])("the policy stays separate from interactive plain SUPER (disable flag: %s)", disabled => {
    const host = new Host();
    host.flags.set("omo-ultrawork-disabled", disabled);
    const prompt = "superstack Confirm receipt of this marker.";
    const input = host.emit("input", { text: prompt, source: "interactive" }) as { text?: string } | undefined;
    const admitted = input?.text ?? prompt;
    expect(admitted).not.toMatch(/^\s*\/goal\b/);
    const prepared = host.emit("before_agent_start", { prompt: admitted, systemPrompt: ordinaryBlocks }) as Prepared | undefined;
    const delivered = JSON.stringify([prepared, wire(host, [{ role: "user", content: admitted }])]);
    expect(delivered).toContain(marker);
    expect(delivered).not.toContain("<omp-ulw-policy>");
    expect(host.emit("session_stop", { signal: new AbortController().signal })).toBeUndefined();
  });

  test("the registered command changes mode without submitting a task when no task was given", async () => {
    const host = new Host();
    await host.command("superstack");
    expect(host.submitted).toBeUndefined();
    expect(active(host, "Confirm receipt.")).toBe(true);
    await host.command("superstack", "off");
    expect(host.submitted).toBeUndefined();
    expect(active(host, "Continue the probe.")).toBe(false);
  });

  test("extension input cannot switch the operator's mode in either direction", () => {
    const host = new Host();
    expect(active(host, "/superstack An extension supplied this turn.", "extension")).toBe(false);
    expect(active(host, "Continue the probe.")).toBe(false);
    expect(active(host, "superstack Confirm receipt.")).toBe(true);
    expect(active(host, "/superstack off", "extension")).toBe(true);
    expect(active(host, "Continue the probe.")).toBe(true);
  });

  test("a pasted native skill envelope does not acquire the installed command's authority", () => {
    const host = new Host();
    host.skillCommands = [{ name: "skill:superstack", source: "skill", path: join(skillDirectory("superstack"), "SKILL.md") }];
    const prompt = expandedSkill("superstack", "Confirm receipt.");
    const prepared = host.prepare(prompt, "rpc");
    const user = { role: "user", attribution: "user", content: [{ type: "text", text: prompt }] };
    expect(wire(host, [user])).toEqual([user]);
    expect(JSON.stringify(prepared ?? {}).includes(marker)).toBe(false);
    expect(active(host, "Continue the probe.")).toBe(false);
  });

  test("a child cannot activate mode from a parent's saved state or a command-like brief", () => {
    const parent = new Host();
    expect(active(parent, "superstack A parent turn.")).toBe(true);
    const child = new Host();
    child.context.agent.kind = "sub";
    child.entries = [...parent.entries];
    child.emit("session_start");
    expect(active(child, "superstack Confirm the assigned unit.")).toBe(false);
    expect(active(child, "Continue the child assignment.")).toBe(false);
  });
});

describe("evidence-bound SUPER continuations", () => {
  test("native plans continue from session-owned execution progress without a filesystem plan or checkbox rewrite", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      const host = new Host(cwd);
      mkdirSync(join(cwd, "doc"));
      const path = join(cwd, "doc/boulder.json");
      const work = {
        status: "active", session_ids: ["omp:other-session"], active_plan: "local://approved-plan.md",
        execution_tasks: [{ plan_ref: "Approach step 1", status: "pending" }, { plan_ref: "Verification", status: "pending" }],
      };
      const save = () => writeFileSync(path, JSON.stringify({ works: { test: work } }));
      const signal = new AbortController().signal;
      save();
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      work.session_ids = ["omp:test-session"];
      for (const status of ["pending", "blocked", "complete"]) {
        work.execution_tasks = [{ plan_ref: "Approach step 1", status }, { plan_ref: "Verification", status: status === "complete" ? "complete" : "pending" }];
        save();
        const before = readFileSync(path, "utf8");
        const result = host.emit("session_stop", { signal }) as Continued;
        expect(result.continue).toBe(true);
        expect(result.additionalContext).toContain("local://approved-plan.md");
        expect(host.emit("session_stop", { signal })).toBeUndefined();
        expect(readFileSync(path, "utf8")).toBe(before);
      }
      work.execution_tasks = [{ plan_ref: "Approach step 1", status: "blocked" }, { plan_ref: "Verification", status: "complete" }];
      save();
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      work.execution_tasks = [{ plan_ref: "Approach step 1", status: "pending" }];
      for (const status of ["paused", "blocked", "complete", "cancelled"]) {
        work.status = status;
        save();
        expect(host.emit("session_stop", { signal })).toBeUndefined();
      }
      expect(existsSync(join(cwd, "doc/plans"))).toBe(false);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("native plan continuation requires a nonempty valid execution task set", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      mkdirSync(join(cwd, "doc"));
      for (const execution_tasks of [undefined, [], [{ plan_ref: "", status: "pending" }], [{ plan_ref: "Approach step 1", status: "approved" }], [{ plan_ref: "Approach step 1", status: "pending" }, null]]) {
        writeFileSync(join(cwd, "doc/boulder.json"), JSON.stringify({ works: { test: {
          status: "active", session_ids: ["omp:test-session"], active_plan: "local://approved-plan.md", execution_tasks,
        } } }));
        expect(new Host(cwd).emit("session_stop", { signal: new AbortController().signal })).toBeUndefined();
      }
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("SUPER Run closes blocked rows while independent and final-verification tasks continue", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      const host = new Host(cwd);
      mkdirSync(join(cwd, "doc/plans"), { recursive: true });
      const plan = join(cwd, "doc/plans/test.md");
      const boulder = join(cwd, "doc/boulder.json");
      const work = { status: "active", session_ids: ["omp:test-session"], active_plan: "doc/plans/test.md" };
      writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
      const signal = new AbortController().signal;
      const blocked = "## Todos\n- [~] 1. Missing product behavior\n- [~] 2. blocked by 1\n";
      for (const remaining of ["- [ ] 3. Independent task\n\n## Final verification wave\n- [ ] F1. Verify delivered work\n", "- [x] 3. Independent task\n\n## Final verification wave\n- [ ] F1. Verify delivered work\n", "- [x] 3. Independent task\n\n## Final verification wave\n- [x] F1. Verify delivered work\n", ""]) {
        writeFileSync(plan, blocked + remaining);
        const result = host.emit("session_stop", { signal });
        if (remaining.includes("- [ ]")) expect((result as Continued).continue).toBe(true);
        else expect(result).toBeUndefined();
        expect(host.emit("session_stop", { signal })).toBeUndefined();
        expect(readFileSync(plan, "utf8")).toBe(blocked + remaining);
        expect(JSON.parse(readFileSync(boulder, "utf8")).works.test.status).toBe("active");
      }
      work.status = "blocked";
      writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      host.emit("session_switch");
      expect(host.emit("session_stop", { signal })).toBeUndefined();
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("structured plans count only labeled rows under the actual TODO and final headings", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      mkdirSync(join(cwd, "doc/plans"), { recursive: true });
      const plan = join(cwd, "doc/plans/test.md");
      writeFileSync(join(cwd, "doc/boulder.json"), JSON.stringify({ works: { test: {
        status: "active", session_ids: ["omp:test-session"], active_plan: "doc/plans/test.md",
      } } }));
      const host = new Host(cwd);
      const signal = new AbortController().signal;
      const notes = [
        "## Scope", "- [ ] 1. Illustration not a task",
        "## Todos ##", "### Wave A", "- [~] T1. Work blocked", "- [ ] Unnumbered note",
        "  - [ ] 2. Nested acceptance", "- [ ] F2. Wrong section",
        "<!--", "- [ ] T3. Commented example", "-->",
        "````markdown", "```", "- [ ] T4. Fenced example", "`````",
        "## Examples", "- [ ] 5. Under the examples heading",
        "## FINAL VERIFICATION WAVE", "- [ ] 6. Not a final verification ID",
      ].join("\r\n");
      writeFileSync(plan, `${notes}\r\n- [X] F1. Verification was done\r\n`);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      writeFileSync(plan, `${notes}\r\n- [ ] F1. Verification remains\r\n`);
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      writeFileSync(plan, "## Notes\n- [ ] 1. Example\n## Todos\n- [ ] Not a numbered task\n");
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      writeFileSync(plan, "~~~markdown\n## Todos\n- [x] 1. Fake structure\n~~~\n* [ ] Legacy task\n");
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("stop persists across restore and tree navigation, and resumes only eligible work from the same session", async () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      const host = new Host(cwd);
      const paths = ["test-session", "other-session"].map(id => {
        const dir = join(cwd, "doc/ulw-loop", id);
        mkdirSync(dir, { recursive: true });
        return join(dir, "goals.json");
      });
      const loop = JSON.stringify({ status: "active", goals: [{ status: "in_progress" }] });
      for (const path of paths) writeFileSync(path, loop);
      mkdirSync(join(cwd, "doc/plans"));
      const boulder = join(cwd, "doc/boulder.json");
      const plan = join(cwd, "doc/plans/test.md");
      const boulderState = JSON.stringify({ works: { test: {
        status: "active", session_ids: ["omp:test-session"], active_plan: "doc/plans/test.md",
      } } });
      writeFileSync(boulder, boulderState);
      writeFileSync(plan, "- [ ] 1. Owned task\n");
      const signal = new AbortController().signal;
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);

      await host.command("stop-continuation");
      await host.command("stop-continuation");
      expect(host.entries).toHaveLength(1);
      expect(host.submitted).toBeUndefined();
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      expect(readFileSync(boulder, "utf8")).toBe(boulderState);
      for (const path of paths) expect(readFileSync(path, "utf8")).toBe(loop);

      const restored = new Host(cwd);
      restored.entries = [...host.entries];
      restored.branch = []; // Navigating before the journal record does not lift the stop.
      restored.emit("session_start");
      restored.emit("session_tree");
      expect(restored.prepare("ordinary follow-up")?.message).toBeUndefined();
      expect(restored.emit("session_stop", { signal })).toBeUndefined();
      restored.sessionId = "other-session";
      restored.emit("session_switch");
      await restored.command("resume-continuation");
      expect(restored.submitted).toBeUndefined();
      expect((restored.emit("session_stop", { signal }) as Continued).additionalContext).toContain(paths[1]);

      restored.sessionId = "test-session";
      restored.emit("session_switch");
      restored.flags.set("omo-ulw-continuation-disabled", true);
      await restored.command("resume-continuation");
      expect(restored.submitted).toBeUndefined();
      restored.flags.set("omo-ulw-continuation-disabled", false);
      expect(restored.emit("session_stop", { signal })).toBeUndefined();
      await restored.command("resume-continuation");
      expect(restored.submitted).toContain(plan);
      expect(restored.emit("session_stop", { signal })).toBeUndefined();
      expect(readFileSync(plan, "utf8")).toBe("- [ ] 1. Owned task\n");

      restored.sessionId = "not-yet-owned";
      restored.emit("session_switch");
      restored.submitted = undefined;
      await restored.command("stop-continuation");
      await restored.command("resume-continuation");
      expect(restored.submitted).toBeUndefined();
      const later = join(cwd, "doc/ulw-loop", restored.sessionId);
      mkdirSync(later);
      writeFileSync(join(later, "goals.json"), loop);
      expect((restored.emit("session_stop", { signal }) as Continued).additionalContext).toContain(later);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("a blocking question needs current evidence; a claimed blocker cannot displace pending work", async () => {
    const host = new Host();
    const ask = () => host.emit("tool_call", { toolName: "ask", input: { html: "<form>Which external key can unlock the only archive?</form>" } });
    expect(await ask()).toBeUndefined(); // No goal: ordinary questions retain the host's contract.
    const quote = "Key unavailable on this machine";
    host.emit("goal_updated", { goal: { id: "g", objective: "Open the archive", createdAt: 5, status: "active" } });
    host.context.hasPendingMessages = () => false;
    host.context.getAsyncJobSnapshot = () => null;
    host.context.runEphemeralTurn = async () => ({
      replyText: JSON.stringify({ decision: "blocked", quote, unblock: "Supply the missing key", answersBlocker: true }),
      assistantMessage: { stopReason: "stop" },
    });
    host.entries.push({ type: "message", message: { timestamp: 6, role: "user", content: "Open the archive" } });
    const observation = (timestamp: number, role: string) => ({ type: "message", message: { timestamp, role, toolName: "read", content: quote } });
    host.entries.push(observation(3, "toolResult"), observation(7, "assistant"));
    expect(await ask()).toMatchObject({ block: true }); // Before goal creation / assistant assertion.
    host.entries.push(observation(8, "toolResult"), observation(9, "assistant"));
    host.context.getAsyncJobSnapshot = () => ({ running: [], delivery: { queued: 1, delivering: false, pendingJobIds: ["lookup"] } });
    expect(await ask()).toMatchObject({ block: true });
    host.context.getAsyncJobSnapshot = () => null;
    expect(await ask()).toBeUndefined();
  });

  test("concurrent interruptions share a refusal; only fresh blocker evidence reopens it after restore", async () => {
    const host = new Host();
    const goal = { id: "active", objective: "Import the records", createdAt: 1, status: "active" };
    host.entries.push({ type: "mode_change", mode: "goal", data: { goal } },
      { type: "message", message: { role: "user", content: goal.objective, timestamp: 2 } });
    host.emit("session_start");
    const deferred = Promise.withResolvers<string>();
    let reviews = 0;
    const setup = (h: Host) => {
      h.context.hasPendingMessages = () => false;
      h.context.getAsyncJobSnapshot = () => null;
      h.context.runEphemeralTurn = async () => {
        reviews++;
        return { replyText: await deferred.promise, assistantMessage: { stopReason: "stop" } };
      };
    };
    setup(host);
    const pause = { toolName: "goal", input: { op: "pause" } };
    const first = host.emit("tool_call", pause);
    expect(await host.emit("tool_call", { toolName: "ask", input: { html: "<form>Pause?</form>" } })).toMatchObject({ block: true });
    deferred.resolve('{"decision":"continue"}');
    expect(await first).toMatchObject({ block: true });
    const resumed = new Host();
    resumed.entries = [...host.entries];
    setup(resumed);
    resumed.emit("session_start");
    const result = (content: string, isError: boolean) => ({ type: "message", message: { role: "toolResult", toolName: "read", timestamp: 3, content, isError } });
    resumed.entries.push(result("An unrelated file", false));
    expect(await resumed.emit("tool_call", pause)).toMatchObject({ block: true });
    expect(reviews).toBe(1);
    resumed.entries.push(result("Unrelated indexing error, run 1", true), result("Unrelated indexing error, run 2", true));
    expect(await resumed.emit("tool_call", pause)).toMatchObject({ block: true });
    expect(reviews).toBe(1);
    const fact = "Permission denied for required records";
    const cite = { type: "message", message: { role: "assistant", timestamp: 4, content: `Import blocked: "${fact}".` } };
    resumed.entries.push(result(`Status from owner registry:\n  records: ${fact}; external approval required\nEnd of response`, false), cite);
    expect(await resumed.emit("tool_call", pause)).toMatchObject({ block: true });
    expect(reviews).toBe(2);
    resumed.entries.push(result(`Run 2: ${fact}`, true), cite);
    expect(await resumed.emit("tool_call", pause)).toMatchObject({ block: true });
    expect(reviews).toBe(2);

    const blocker = "The owner revoked the import credential";
    resumed.entries.push({
      type: "custom_message", customType: "async-result", attribution: "agent", display: true,
      timestamp: new Date(5).toISOString(),
      details: { meta: { source: { type: "report", value: "background job delivery" } }, jobs: [{ jobId: "registry", type: "bash", status: "failed" }] },
      content: `<system-notice>\nBackground job registry has completed.\nResume your work using the result below.\nRegistry response:\n${blocker}\n\nCommand exited with code 1\n</system-notice>`,
    }, { type: "message", message: { role: "assistant", timestamp: 6, content: `Cannot import: ${blocker}.` } });
    resumed.context.runEphemeralTurn = async () => {
      reviews++;
      return { replyText: JSON.stringify({ decision: "blocked", quote: blocker, unblock: "Owner restores the credential" }), assistantMessage: { stopReason: "stop" } };
    };
    expect(await resumed.emit("tool_call", pause)).toBeUndefined();
    expect(reviews).toBe(3);
  });

  test("only a current user stop can authorize a pause while a job runs", async () => {
    const host = new Host();
    const pause = () => host.emit("tool_call", { toolName: "goal", input: { op: "pause" } });
    const goal = { id: "current", objective: "Finish the import", createdAt: 1, status: "active" };
    host.emit("goal_updated", { goal });
    host.context.hasPendingMessages = () => false;
    host.context.getAsyncJobSnapshot = () => ({ running: ["import"], delivery: { queued: 0, delivering: false, pendingJobIds: [] } });
    const quote = "Stop the entire import";
    const reply = { replyText: JSON.stringify({ decision: "user_requested", action: "pause", quote }), assistantMessage: { stopReason: "stop" } };
    let reviews = 0;
    host.context.runEphemeralTurn = async () => { reviews++; return reply; };
    host.entries.push({ type: "message", message: { timestamp: 2, role: "user", content: "Is the input format correct?" } },
      { type: "message", message: { timestamp: 3, role: "user", synthetic: true, content: quote } });
    expect(await pause()).toMatchObject({ block: true });
    host.entries.push({ type: "message", message: { timestamp: 4, role: "user", content: quote } });
    const ask = () => host.emit("tool_call", { toolName: "ask", input: { html: "<form>Should I pause?</form>" } });
    expect(await ask()).toMatchObject({ block: true });
    expect(await ask()).toMatchObject({ block: true });
    expect(reviews).toBe(2);
    expect(await pause()).toBeUndefined();
    expect(reviews).toBe(3);
    host.context.runEphemeralTurn = async () => {
      host.emit("goal_updated", { goal: { ...goal, id: "replacement" } });
      return reply;
    };
    expect(await pause()).toMatchObject({ block: true });
  });

  test("native control retries a host refusal and resumes only the same goal paused by this command", async () => {
    const host = new Host();
    const objective = "super preserve the goal";
    expect(host.emit("input", { text: `/${objective}`, source: "interactive" })).toEqual({ text: `/goal ${objective}` });
    let goal: { readonly id: string; readonly objective: string; readonly status: "active" | "paused" } = { id: "owned", objective, status: "active" };
    host.emit("goal_updated", { goal });
    const nativeCalls: string[] = [];
    let busy = true;
    host.context.sessionModes = {
      getState: () => ({ goal }),
      set: async request => {
        nativeCalls.push(request.action);
        if (busy) return { ok: false, code: "busy", message: "busy turn" };
        goal = { ...goal, status: request.action === "pause" ? "paused" : "active" };
        host.emit("goal_updated", { goal });
        host.entries.push({ type: "mode_change", mode: goal.status === "paused" ? "goal_paused" : "goal", data: { goal } });
        return { ok: true, changed: true, state: { goal } };
      },
    };
    await host.command("stop-continuation");
    expect(goal.status).toBe("active");
    expect(host.warnings.at(-1)).toContain("/goal pause");
    expect(host.notices).toHaveLength(0);
    busy = false;
    host.branch = []; // Move to a leaf written before the live goal was created.
    host.emit("session_tree");
    await host.command("stop-continuation");
    expect(goal.status).toBe("paused");
    host.branch = undefined;
    host.emit("session_start");
    host.prepare("ordinary follow-up");
    expect(nativeCalls).toEqual(["pause", "pause"]);
    host.branch = [{ type: "mode_change", mode: "goal", data: { goal: { ...goal, status: "active" } } }];
    host.emit("session_tree");
    await host.command("resume-continuation");
    expect(nativeCalls).toEqual(["pause", "pause", "resume"]);
    expect(goal).toEqual({ id: "owned", objective, status: "active" });
    expect(host.submitted).toBeUndefined();

    await host.command("stop-continuation");
    goal = { id: "replacement", objective, status: "paused" };
    host.emit("goal_updated", { goal });
    await host.command("resume-continuation");
    expect(nativeCalls).toEqual(["pause", "pause", "resume", "pause"]);
    expect(goal.status).toBe("paused");
    goal = { ...goal, status: "active" };
    host.emit("goal_updated", { goal });
    await host.command("stop-continuation");
    expect(nativeCalls).toEqual(["pause", "pause", "resume", "pause"]);
    expect(host.warnings.at(-1)).toContain("/goal pause");
  });

  test("tree navigation never resurrects a dropped goal; a session reload reconciles even with the same ID", () => {
    const host = new Host();
    const goal = { id: "original", objective: "Finish the import", status: "active" };
    const input = { text: "super handle the next request", source: "interactive" };
    host.emit("goal_updated", { goal });
    host.emit("goal_updated", { goal: null });
    host.branch = [{ type: "mode_change", mode: "goal", data: { goal } }];
    host.emit("session_tree");
    expect(host.emit("input", input)).toEqual({ text: `/goal ${input.text}` });
    for (const id of [host.sessionId, "different-session"]) {
      host.emit("goal_updated", { goal });
      host.sessionId = id;
      host.branch = [];
      host.emit("session_switch");
      expect(host.emit("input", input)).toEqual({ text: `/goal ${input.text}` });
    }
  });

  test("loop continuation is session-owned, progress-sensitive, cancellation-aware and stops for paused/blocked/completed work", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      const host = new Host(cwd);
      const dir = join(cwd, "doc/ulw-loop/test-session");
      mkdirSync(dir, { recursive: true });
      const path = join(dir, "goals.json");
      const state = { status: "active", goals: [{ status: "pending" }], attempt: 1 };
      writeFileSync(path, JSON.stringify(state));
      const signal = new AbortController().signal;
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      state.attempt++;
      writeFileSync(path, JSON.stringify(state));
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      for (const status of ["paused", "blocked", "failed", "complete", "cancelled"]) {
        writeFileSync(path, JSON.stringify({ ...state, status }));
        expect(host.emit("session_stop", { signal })).toBeUndefined();
      }
      writeFileSync(path, JSON.stringify({ ...state, attempt: 3 }));
      const cancelled = new AbortController();
      cancelled.abort();
      expect(host.emit("session_stop", { signal: cancelled.signal })).toBeUndefined();
      host.flags.set("omo-ulw-continuation-disabled", true);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      host.flags.set("omo-ulw-continuation-disabled", false);
      writeFileSync(path, "{");
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      expect(host.warnings).toHaveLength(1);
      const bounded = new Host(cwd);
      for (let attempt = 0; attempt < 8; attempt++) {
        writeFileSync(path, JSON.stringify({ ...state, attempt }));
        expect((bounded.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      }
      writeFileSync(path, JSON.stringify({ ...state, attempt: 8 }));
      expect(bounded.emit("session_stop", { signal })).toBeUndefined();
      bounded.prepare("continue");
      expect((bounded.emit("session_stop", { signal }) as Continued).continue).toBe(true);
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });

  test("SUPER Run continuation finishes final gates after checkboxes and stops only at terminal or stale state", () => {
    const cwd = mkdtempSync(join(tmpdir(), "omo-super-test-"));
    try {
      const host = new Host(cwd);
      mkdirSync(join(cwd, "doc/plans"), { recursive: true });
      const plan = join(cwd, "doc/plans/test.md");
      writeFileSync(plan, "- [ ] 1. Deliver the criterion\n");
      const boulder = join(cwd, "doc/boulder.json");
      const work = { status: "active", session_ids: ["omp:other-session"], active_plan: "doc/plans/test.md" };
      writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
      const signal = new AbortController().signal;
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      work.session_ids = ["omp:test-session"];
      writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      writeFileSync(plan, "- [x] 1. Deliver the criterion\n");
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
      for (const status of ["complete", "paused", "blocked", "failed", "cancelled"]) {
        work.status = status;
        writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
        expect(host.emit("session_stop", { signal })).toBeUndefined();
      }
      work.status = "active";
      writeFileSync(boulder, JSON.stringify({ works: { test: work } }));
      for (const text of ["No countable tasks\n", "```markdown\n- [ ] Example only\n```\n"]) {
        writeFileSync(plan, text);
        expect(host.emit("session_stop", { signal })).toBeUndefined();
      }
      writeFileSync(plan, "- [X] 1. Deliver the criterion\n");
      expect((host.emit("session_stop", { signal }) as Continued).continue).toBe(true);
      expect(host.emit("session_stop", { signal })).toBeUndefined();
    } finally { rmSync(cwd, { recursive: true, force: true }); }
  });
});
