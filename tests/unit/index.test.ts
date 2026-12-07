import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import ompSuper from "../../index";
import { renderPreset } from "../../src/request/presets";
import type { SuperContext } from "../../src/workflows/super";
import { superDirective } from "../../src/workflows/super";

type Handler = (event: never, ctx: never) => unknown;

async function runStartHooks(
  handlers: ReadonlyMap<string, readonly Handler[]>,
  event: { readonly prompt: string; readonly systemPrompt: readonly string[] },
  ctx: unknown,
): Promise<readonly string[]> {
  const hooks = handlers.get("before_agent_start");
  if (!hooks?.length) throw new Error("Expected before_agent_start hooks");
  let blocks = event.systemPrompt;
  for (const hook of hooks) {
    const result: unknown = await Reflect.apply(hook, undefined, [{ ...event, systemPrompt: blocks }, ctx]);
    if (typeof result === "object" && result !== null && "systemPrompt" in result &&
        Array.isArray(result.systemPrompt) && result.systemPrompt.every((block: unknown) => typeof block === "string")) {
      blocks = result.systemPrompt;
    }
  }
  return blocks;
}

type ProbeCommand = { readonly description: string; readonly handler: (args: string, ctx: SuperContext) => Promise<void> };

function createProbeHost() {
  const labels: string[] = [];
  const commands = new Map<string, ProbeCommand>();
  const handlers = new Map<string, Handler[]>();
  const sent: string[] = [];
  const host = {
    setLabel: (label: string) => { labels.push(label); },
    getCommands: () => [], getActiveTools: () => [], getAllTools: () => [],
    registerCommand: (name: string, command: ProbeCommand) => { commands.set(name, command); },
    sendUserMessage: (content: string) => { sent.push(content); },
    registerFlag: () => {}, getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  };
  return { host, labels, commands, handlers, sent };
}

async function expectCoreBehavior(probe: ReturnType<typeof createProbeHost>): Promise<void> {
  expect(probe.labels).toEqual(["gjc-superkit"]);
  const command = probe.commands.get("super");
  if (!command) throw new Error("Expected the SUPER command");
  expect(command.description).toBe("Enable SUPER mode");
  expect(probe.handlers.has("input")).toBe(true);
  expect(probe.handlers.has("before_provider_request")).toBe(true);
  const ctx: SuperContext & { mode: "rpc"; model: { id: string; api: string } } = {
    cwd: ".", mode: "rpc", agent: { kind: "main" },
    sessionManager: { getSessionId: () => "provider-removal", getBranch: () => [] },
    ui: { notify: () => {} }, model: { id: "gpt-6.1-sol", api: "openai-completions" },
  };
  const base = readFileSync(new URL("../fixtures/omp-system-prompt.md", import.meta.url), "utf8");
  const normal = await runStartHooks(probe.handlers, { prompt: "implement the task", systemPrompt: [base] }, ctx);
  const profile = renderPreset({ id: "gpt-6.1-sol" }, { surface: "app", toolNames: [] });
  if (!profile) throw new Error("Expected the target model preset");
  expect(normal[0]).toContain("<omp-model-preset>");
  expect(normal.join("\n")).toContain(profile.prompt);
  const superBlocks = await runStartHooks(probe.handlers, { prompt: "super inspect the task", systemPrompt: [base] }, ctx);
  expect(superBlocks.join("\n")).toContain(superDirective);
  await command.handler("inspect the task", ctx);
  expect(probe.sent).toEqual(["super inspect the task"]);
}

test("the main extension ignores a host registerProvider instead of registering Google AI Ultra", async () => {
  const probe = createProbeHost();
  const registered: string[] = [];
  const hostWithProvider = {
    ...probe.host,
    registerProvider: (id: string, _config?: unknown) => { registered.push(id); },
  };
  await ompSuper(hostWithProvider);
  await expectCoreBehavior(probe);
  expect(registered).toEqual([]);
});

test("the main extension keeps labels, target guidance and SUPER behavior without registerProvider", async () => {
  const probe = createProbeHost();
  await ompSuper(probe.host);
  await expectCoreBehavior(probe);
});

test("built-in Kiro only guides callable Eval and leaves the transcript and tool declarations intact", async () => {
  const handlers = new Map<string, Handler>();
  const parameters = { type: "object", properties: { language: { const: "js" } } };
  const evalTool = { name: "eval", parameters };
  const readTool = { name: "read" };
  let active = ["eval", "read"];
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => active, getAllTools: () => [evalTool, readTool],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, handler); },
  });
  const ctx = {
    model: { id: "claude-haiku-4.5", provider: "kiro", api: "kiro-api" },
    agent: { kind: "main" }, sessionManager: { getSessionId: () => "local-kiro" },
  };
  const hook = handlers.get("before_provider_request");
  if (!hook) throw new Error("Expected the provider hook");
  const read = { toolSpecification: { name: "read", inputSchema: { json: { type: "object" } } } };
  const cell = { toolSpecification: { name: "eval", inputSchema: { json: parameters } } };
  const historicalCell = { toolSpecification: { name: "eval", inputSchema: { json: { type: "object", properties: {} } } } };
  const history = [{ userInputMessage: { content: "Original system prompt and first user turn" } }];
  const content = "Do not change this quoted example:\n\n<omp-code-mode>quoted user text</omp-code-mode>";
  const request = (tools: readonly (typeof cell | typeof read)[]) => ({
    conversationState: { history, currentMessage: { userInputMessage: { content, userInputMessageContext: { tools } } } },
  });
  const project = (payload: unknown) => hook({ payload } as never, ctx as never);
  const original = request([read, cell]);
  const projected = project(original) as typeof original;
  const text = projected.conversationState.currentMessage.userInputMessage.content;
  expect(text.slice(0, content.length)).toBe(content);
  expect(text.slice(content.length)).toMatch(/^\n\n<omp-code-mode>[\s\S]+<\/omp-code-mode>$/);
  expect({ ...projected.conversationState.currentMessage.userInputMessage, content }).toEqual(original.conversationState.currentMessage.userInputMessage);
  expect(projected.conversationState.history).toBe(history);
  expect(project(projected)).toBe(projected);

  const missing = request([read]);
  const placeholder = request([read, historicalCell]);
  expect(project(missing)).toBe(missing);
  expect(project(placeholder)).toBe(placeholder);
  active = ["read"];
  expect(project(original)).toBe(original);
});

test("unsupported models preserve native policy and tools at turn start and after supported-model fallback", async () => {
  const embed = '  - Picture that exists (file, URL) or a web page to show? `<img src="…" alt="…">` / `<iframe src="…" title="…"></iframe>`, alone on its line; renders inline, a page live or as one screenshot, plus a link.\n    - `src`: an http(s) URL, a data: URI, or a file path relative to the working directory; `<iframe>` takes a URL or a local HTML file.';
  const base = readFileSync(new URL("../fixtures/omp-system-prompt.md", import.meta.url), "utf8").replace("\n§ Runtime", `\n${embed}\n\n§ Runtime`);
  const nativeTools = ["eval", "todo", "bash"].map(name => ({
    type: "function",
    function: {
      name,
      description: name === "eval" ? [
        "One cell per call; top-level state persists, including across compaction.",
        "For 2+ independent items, use a named `workpool()`; results auto-deliver.",
        "<prelude>", "```",
        "sh(command, cwd?, timeout?); JS: await sh(…) or await sh`cmd ${arg}` — embedded bash engine, runs to completion (never backgrounded)",
        "  returns stdout+stderr; non-zero exit raises ShellError (.exit_code/.exitCode, .output)",
        "  JS interpolations are shell-quoted; starts in the session cwd unless cwd is given",
        "```", "</prelude>",
      ].join("\n")
        : name === "todo" ? "`todo` NEVER takes a turn of its own: emit it in the same response as your next real tool call (parallel tool calls), `init` beside the first read or action, `done`/`start` beside the next action or check. A response whose only call is `todo` wastes a full model round trip.\nTasks identified by verbatim content, NEVER generated IDs (task-1)."
        : "Persistent bash 5.3.\ncwd will reset after each turn, don't rely on cd; `pty` = interactive.",
      parameters: { type: "object", properties: name === "eval" ? { language: { enum: ["py", "js"] } } : { value: { type: "string" } } },
    },
  }));
  for (const initialModel of ["unknown-model", "gpt-6.1-sol", "gpt-6.1-terra", "gemini-3.5-flash"]) {
    const handlers = new Map<string, Handler[]>();
    let activeTools = ["eval", "todo", "bash"];
    await ompSuper({
      setLabel: () => {}, getCommands: () => [], getActiveTools: () => activeTools, getAllTools: () => nativeTools.map(tool => tool.function),
      registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
      getFlag: () => false, appendEntry: () => {},
      on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
    });
    const ctx = {
      cwd: ".", mode: "rpc", agent: { kind: "main" },
      sessionManager: { getSessionId: () => "native-fallback", getBranch: () => [] },
      ui: { notify: () => {} }, model: { id: initialModel, api: "openai-completions" },
    };
    let blocks = [base];
    for (const handler of handlers.get("before_agent_start") ?? []) {
      const result = Reflect.apply(handler, undefined, [{ prompt: "ordinary task", systemPrompt: blocks }, ctx]);
      if (typeof result === "object" && result !== null && "systemPrompt" in result && Array.isArray(result.systemPrompt)) blocks = result.systemPrompt;
    }
    const nativeRegion = base.slice(base.indexOf("\n§ Tool Policy\n"));
    if (initialModel === "unknown-model") expect(blocks[0].slice(blocks[0].indexOf("\n§ Tool Policy\n"))).toBe(nativeRegion);
    const request = handlers.get("before_provider_request")?.[0];
    if (!request) throw new Error("Expected provider request hook");
    const payload = { messages: [{ role: "system", content: blocks[0] }], tools: nativeTools };
    for (const id of ["unknown-model", "gpt-6.1-sol", "gpt-6.1-terra", "gemini-3.5-flash", "gemini-4-hydrogen-xhigh", "unknown-model"]) {
      ctx.model.id = id;
      const result: unknown = Reflect.apply(request, undefined, [{ payload }, ctx]);
      if (typeof result !== "object" || result === null || !("messages" in result) || !Array.isArray(result.messages) || !("tools" in result)) throw new Error("Expected provider payload");
      const message: unknown = result.messages[0];
      if (typeof message !== "object" || message === null || !("content" in message) || typeof message.content !== "string") throw new Error("Expected system content");
      expect(message.content.split(embed.trimStart())).toHaveLength(2);
      expect(message.content.match(/<\/?omp-model-preset>/g)).toEqual(["<omp-model-preset>", "</omp-model-preset>"]);
      expect(message.content).toContain("<omp-code-mode>");
      if (id === "unknown-model") {
        expect(message.content.slice(message.content.indexOf("\n§ Tool Policy\n"))).toBe(nativeRegion);
        expect(result.tools).toEqual(nativeTools);
      } else {
        expect(message.content.slice(message.content.indexOf("\n§ Tool Policy\n"))).not.toBe(nativeRegion);
        expect(message.content).toMatch(/Never make a todo-only turn: (?:send|emit) todo in the same response as the next real tool call\./);
        // The prompt steers usage; helper documentation stays in the native tool.
        expect(message.content).not.toContain("Use `sh()`");
        expect(result.tools).toEqual(nativeTools.map(tool => ({
          ...tool,
          function: {
            ...tool.function,
            description: tool.function.name === "eval"
              ? tool.function.description.replace("For 2+ independent items, use a named `workpool()`; results auto-deliver.", "`workpool()` results auto-deliver.")
              : tool.function.name === "todo"
                ? tool.function.description.replace("`todo` NEVER takes a turn of its own: emit it in the same response as your next real tool call (parallel tool calls), ", "").replace(" A response whose only call is `todo` wastes a full model round trip.", "")
                : tool.function.description,
          },
        })));
      }
    }
    // The current tool-dependent profile, not stale preset text or tool descriptions, owns coverage.
    ctx.model.id = "gpt-6.1-terra";
    activeTools = ["bash"];
    const missingCoverage: unknown = Reflect.apply(request, undefined, [{ payload }, ctx]);
    if (typeof missingCoverage !== "object" || missingCoverage === null || !("tools" in missingCoverage)) throw new Error("Expected provider tools");
    expect(missingCoverage.tools).toEqual(nativeTools.map(tool => ({
      ...tool,
      function: {
        ...tool.function,
        description: tool.function.description
          .replace("For 2+ independent items, use a named `workpool()`; results auto-deliver.", "`workpool()` results auto-deliver.")
          .replace(" (parallel tool calls)", ""),
      },
    })));
  }
});

test("provider fallback refreshes the profile even with identical model id and name", async () => {
  const handlers = new Map<string, Handler[]>();
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => [], getAllTools: () => [],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx: SuperContext & { mode: "rpc"; model: { id: string; name: string; provider: string; api: string } } = {
    cwd: ".", mode: "rpc", agent: { kind: "main" },
    sessionManager: { getSessionId: () => "profile-test", getBranch: () => [] },
    ui: { notify: message => { throw new Error(message); } },
    model: { id: "deepseek-v4-flash", name: "DeepSeek V4 Flash", provider: "deepseek", api: "openai-completions" },
  };
  const base = "Host\n§ Role\nRole\n§ Runtime\nRuntime\n§ Tool Policy\nPolicy\n# Tool I/O\nTools\n# Delegation\nDelegation\n§ Workflow\nWorkflow";
  let blocks = [base];
  for (const handler of handlers.get("before_agent_start") ?? []) {
    const result = handler({ prompt: "ordinary task", systemPrompt: blocks } as never, ctx as never);
    if (typeof result === "object" && result !== null && "systemPrompt" in result && Array.isArray(result.systemPrompt) && result.systemPrompt.every((block: unknown) => typeof block === "string")) blocks = result.systemPrompt;
  }
  const hook = handlers.get("before_provider_request")![0];
  const payload = { messages: [{ role: "system", content: blocks.join("\n") }] };
  for (const provider of ["deepseek", "openrouter", "deepseek", "openrouter"]) {
    ctx.model.provider = provider;
    const prompt = renderPreset(ctx.model, { surface: "app", toolNames: [] })!.prompt;
    const content = payload.messages[0].content.replace(/<omp-model-preset>[\s\S]*?<\/omp-model-preset>/g, () => `<omp-model-preset>\n${prompt}\n</omp-model-preset>`);
    expect(hook({ payload } as never, ctx as never)).toEqual({ messages: [{ role: "system", content }] });
  }
});

test("SUPER policy refreshes stale system blocks across model fallback without touching user or tool text", async () => {
  const handlers = new Map<string, Handler[]>();
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => [], getAllTools: () => [],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx: SuperContext & { mode: "rpc"; model: { id: string; api: string } } = {
    cwd: ".", mode: "rpc", agent: { kind: "main" },
    sessionManager: { getSessionId: () => "model-fallback", getBranch: () => [] },
    ui: { notify: () => {} }, model: { id: "gpt-6.1-sol", api: "openai-completions" },
  };
  let blocks = ["custom host and project rules"];
  for (const handler of handlers.get("before_agent_start") ?? []) {
    const result = handler({ prompt: "super perform the task", systemPrompt: blocks } as never, ctx as never);
    if (typeof result === "object" && result !== null && "systemPrompt" in result && Array.isArray(result.systemPrompt) && result.systemPrompt.every((block: unknown) => typeof block === "string")) blocks = result.systemPrompt;
  }
  const original = blocks.join("\n");
  const stale = original.replace(superDirective, "previously shipped policy");
  const payload = { messages: [{ role: "system", content: stale }, { role: "user", content: stale }, { role: "tool", content: stale }], tools: [{ type: "function", function: { name: "task", description: "Read-only research MUST use `scout` only when files unknown." } }] };
  const hook = handlers.get("before_provider_request")![0];
  for (const id of ["gpt-6-astra", "gpt-6.1-sol", "gpt-6-astra-fast", "unknown-model"]) {
    ctx.model.id = id;
    expect(hook({ payload } as never, ctx as never)).toEqual({ ...payload, messages: [{ role: "system", content: original }, payload.messages[1], payload.messages[2]] });
  }
});

test("child profiles follow their model while preserving role, assignment, tools and completion", async () => {
  const handlers = new Map<string, Handler[]>();
  let activeTools = ["read", "eval"];
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => activeTools, getAllTools: () => [{ name: "read" }, { name: "eval" }, { name: "ask" }],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx: SuperContext & { mode: "rpc"; model: { id: string; name: string; provider: string; api: string } } = {
    cwd: ".", mode: "rpc", agent: { kind: "sub" },
    sessionManager: { getSessionId: () => "child-assignment", getBranch: () => [] },
    ui: { notify: () => {} },
    model: { id: "gpt-6.1-terra", name: "GPT 6.1 Terra", provider: "openai", api: "openai-completions" },
  };
  const base = "Host\n§ Role\nOriginal host role\n§ Runtime\nRuntime\n§ Tool Policy\nPolicy\n# Tool I/O\nTools\n# Delegation\nDelegation\n§ Workflow\nChild verification policy";
  const assignment = [base, "<project-context>Keep project rules</project-context>", "§ Role\nRead-only specialist\n§ Context\nChild assignment\n§ Completion\nReturn through host protocol"];
  const blocks = await runStartHooks(handlers, { prompt: "implement the assigned unit", systemPrompt: assignment }, ctx);
  const profile = renderPreset({ id: "gpt-6-astra" }, { surface: "app", toolNames: [], subagent: true });
  if (!profile) throw new Error("Expected initial child preset");
  const orderedTodos = blocks[1];
  expect(orderedTodos).toMatch(/^# User-ordered TODOs\n/);
  expect(blocks.slice(2)).toEqual(assignment.slice(1));
  expect(assignment[0]).toBe(base);
  const [, opening, originalProfile] = /<omp-model-preset>\n([^\n]+\n\n)([\s\S]*?)\n<\/omp-model-preset>/.exec(blocks[0]) ?? [];
  if (!opening || !originalProfile) throw new Error("Expected child opening and preset block");
  expect(originalProfile.slice(0, profile.prompt.length)).toBe(profile.prompt);
  const prefix = `<omp-model-preset>\n${opening}`;
  const scope = originalProfile.slice(profile.prompt.length);
  const user = { role: "user", content: blocks[0] };
  const tools = [{ type: "function", function: { name: "read", parameters: { type: "object" } } }];
  const hook = handlers.get("before_provider_request")?.[0];
  if (!hook) throw new Error("Expected the provider hook");
  for (const id of ["claude-haiku-5.5", "gpt-6.1-terra-fast", "gemini-4", "google/gemini-4-hydrogen", "gemini-4-hydrogen-xhigh", "deepseek-v4.1-flash", "unknown-model", "gpt-6-astra"]) {
    ctx.model.id = id;
    ctx.model.name = id;
    const expected = id === "unknown-model"
      ? "Original host role"
      : renderPreset(ctx.model, { surface: "app", toolNames: ["read"], subagent: true })?.prompt;
    expect(expected).toBeDefined();
    const payload = { messages: [...blocks.map(content => ({ role: "system", content })), user], tools };
    const updated = hook({ payload } as never, ctx as never) as typeof payload;
    expect(updated.messages[0].content).toContain(`${prefix}${expected}${scope}\n</omp-model-preset>`);
    expect(updated.messages.slice(1)).toEqual(payload.messages.slice(1));
    expect(updated.messages.at(-1)).toBe(user);
    expect(updated.tools).toBe(tools);
    expect(updated.messages[0].content.match(/<\/?omp-model-preset>/g)).toEqual(["<omp-model-preset>", "</omp-model-preset>"]);
    expect(updated.messages[0].content).not.toContain("<omp-ulw-policy>");
    expect(hook({ payload: updated } as never, ctx as never)).toBe(updated);
  }
  // A new turn must use the child's current tool set, not a parent's or an earlier turn's.
  activeTools = ["read"];
  const currentPayload = { messages: blocks.map(content => ({ role: "system", content })), tools };
  const refreshed: unknown = Reflect.apply(hook, undefined, [{ payload: currentPayload }, ctx]);
  if (typeof refreshed !== "object" || refreshed === null || !("messages" in refreshed) || !Array.isArray(refreshed.messages)) {
    throw new Error("Expected refreshed provider messages");
  }
  const currentProfile = renderPreset(ctx.model, { surface: "app", toolNames: activeTools, subagent: true });
  if (!currentProfile) throw new Error("Expected selected child profile");
  expect(refreshed.messages[0].content).toContain(`${prefix}${currentProfile.prompt}`);
  const nextBlocks = await runStartHooks(handlers, { prompt: "continue", systemPrompt: assignment }, ctx);
  const nextProfile = renderPreset(ctx.model, { surface: "app", toolNames: [], subagent: true });
  if (!nextProfile) throw new Error("Expected next turn's child preset");
  expect(nextBlocks[0]).toContain(`${prefix}${nextProfile.prompt}`);
  expect(nextBlocks.slice(1)).toEqual([orderedTodos, ...assignment.slice(1)]);
});

test("custom child prompts and their request payloads remain untouched", async () => {
  const handlers = new Map<string, Handler[]>();
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => ["read"], getAllTools: () => [{ name: "read" }],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx = {
    cwd: ".", mode: "rpc", agent: { kind: "sub" },
    sessionManager: { getSessionId: () => "custom-child", getBranch: () => [] },
    ui: { notify: () => {} },
    model: { id: "gpt-6-astra", api: "openai-completions" },
  };
  const systemPrompt = ["Custom child system", "Assignment and completion"];
  for (const handler of handlers.get("before_agent_start") ?? []) {
    expect(handler({ prompt: "super inspect", systemPrompt } as never, ctx as never)).toBeUndefined();
  }
  const payload = { messages: systemPrompt.map(content => ({ role: "system", content })) };
  expect(handlers.get("before_provider_request")![0]({ payload } as never, ctx as never)).toBe(payload);
});

test("inactive tools mentioned by the host do not enable preset branches", async () => {
  const handlers = new Map<string, Handler[]>();
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => ["read"], getAllTools: () => [{ name: "read" }, { name: "ask" }],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx: SuperContext & { mode: "rpc"; model: { id: string; name: string; provider: string; api: string } } = {
    cwd: ".", mode: "rpc", agent: { kind: "main" },
    sessionManager: { getSessionId: () => "tool-availability", getBranch: () => [] },
    ui: { notify: () => {} },
    model: { id: "gpt-6-astra", name: "GPT 6 Astra", provider: "openai", api: "openai-completions" },
  };
  const base = "Host\n§ Role\nRole\n§ Runtime\nRuntime\n§ Tool Policy\nPolicy mentions `ask`\n# Tool I/O\nTools\n# Delegation\nDelegation\n§ Workflow\nWorkflow";
  const blocks = await runStartHooks(handlers, { prompt: "implement this", systemPrompt: [base] }, ctx);
  expect(blocks[0]).toContain("<omp-model-preset>");
  expect(blocks.join("\n")).not.toContain("through ask when it is available");
});

test("print and json surfaces use app routing without terminal-only preambles", async () => {
  for (const mode of ["print", "json"] as const) {
    const handlers = new Map<string, Handler[]>();
    await ompSuper({
      setLabel: () => {}, getCommands: () => [], getActiveTools: () => [], getAllTools: () => [],
      registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
      getFlag: () => false, appendEntry: () => {},
      on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
    });
    const ctx: SuperContext & { mode: typeof mode; model: { id: string; name: string; provider: string; api: string } } = {
      cwd: ".", mode, agent: { kind: "main" },
      sessionManager: { getSessionId: () => `surface-${mode}`, getBranch: () => [] },
      ui: { notify: () => {} },
      model: { id: "gpt-6-astra", name: "GPT 6 Astra", provider: "openai", api: "openai-completions" },
    };
    const base = "Host\n§ Role\nRole\n§ Runtime\nRuntime\n§ Tool Policy\nPolicy\n# Tool I/O\nTools\n# Delegation\nDelegation\n§ Workflow\nWorkflow";
    let blocks = [base];
    for (const handler of handlers.get("before_agent_start") ?? []) {
      const result = handler({ prompt: "implement this", systemPrompt: blocks } as never, ctx as never);
      if (typeof result === "object" && result !== null && "systemPrompt" in result && Array.isArray(result.systemPrompt)) blocks = result.systemPrompt as string[];
    }
    const preset = blocks.join("\n");
    expect(preset).not.toContain("Open every turn with one short routing line");
    expect(preset).not.toContain("I read this as [intent]");
  }
});

test("native prewalk rewriting preserves user and tool content and unsupported profiles", async () => {
  const handlers = new Map<string, Handler[]>();
  await ompSuper({
    setLabel: () => {}, getCommands: () => [], getActiveTools: () => [], getAllTools: () => [],
    registerCommand: () => {}, sendUserMessage: () => {}, registerFlag: () => {},
    getFlag: () => false, appendEntry: () => {},
    on: (event: string, handler: Handler) => { handlers.set(event, [...(handlers.get(event) ?? []), handler]); },
  });
  const ctx = {
    cwd: ".", mode: "rpc", agent: { kind: "main" },
    sessionManager: { getSessionId: () => "prewalk-context", getBranch: () => [] },
    ui: { notify: () => {} }, model: { id: "gpt-6.1-sol", api: "openai-completions" },
  };
  const contextHooks = handlers.get("context");
  if (!contextHooks?.length) throw new Error("Expected context hooks");
  const systemPrompt = [readFileSync(new URL("../fixtures/omp-system-prompt.md", import.meta.url), "utf8")];
  await runStartHooks(handlers, { prompt: "inspect the task", systemPrompt }, ctx);
  const content = "STOP: In NEXT reply write complete plan. Use todo to capture 5–9 items.";
  const user = { role: "user", content };
  const tool = { role: "toolResult", content };
  const custom = { role: "custom", customType: "user-note", content, display: false };
  const native = { role: "custom", customType: "prewalk-plan", content, display: false };
  const messages = [user, tool, custom, native];
  function applyContext(): unknown[] {
    let current: unknown[] = messages;
    for (const hook of contextHooks ?? []) {
      const result = Reflect.apply(hook, undefined, [{ messages: current }, ctx]);
      if (result && typeof result === "object" && "messages" in result && Array.isArray(result.messages)) current = result.messages;
    }
    return current;
  }
  const projected = applyContext();
  const rewritten = projected[3];
  if (typeof rewritten !== "object" || rewritten === null || !("content" in rewritten) || typeof rewritten.content !== "string") throw new Error("Expected native steering text");
  expect(projected.slice(0, 3)).toEqual([user, tool, custom]);
  expect({ ...rewritten, content }).toEqual(native);
  expect(rewritten.content).toContain("Reuse the approved plan");
  expect(rewritten.content).not.toContain("5–9 items");
  expect(native.content).toBe(content);
  ctx.model.id = "unknown-model";
  expect(applyContext()).toBe(messages);
});
