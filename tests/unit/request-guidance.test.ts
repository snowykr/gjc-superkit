import { expect, test } from "bun:test";
import { readFileSync } from "node:fs";
import install from "../../index";
import { adaptResearchRouting, taskWorkerSelection } from "../../src/request/host";
import { renderPreset } from "../../src/request/presets";

const native = readFileSync(new URL("../fixtures/omp-system-prompt.md", import.meta.url), "utf8");
const schema = { type: "object", properties: { language: { enum: ["js", "py"] } } };
const defs = ["eval", "task", "bash"].map(name => ({ name, description: name, parameters: schema }));
const tools = defs.map(tool => ({ name: `_${tool.name}`, input_schema: tool.parameters, description: tool.description }));
const claude = { id: "claude-sonnet-5-5", api: "anthropic-messages" };
const codeMarker = "<omp-code-mode>";

function session(base: string, { subagent = false, model = claude, active = defs.map(tool => tool.name) } = {}) {
  type Handler = (event: never, ctx: never) => unknown;
  const handlers = new Map<string, Handler[]>();
  install({
    setLabel() {}, getCommands: () => [], registerCommand() {}, registerFlag() {}, sendUserMessage() {}, appendEntry() {}, getFlag: () => false,
    getActiveTools: () => active, getAllTools: () => defs,
    on: (key: string, handler: Handler) => { handlers.set(key, [...handlers.get(key) ?? [], handler]); },
  });
  const ctx = { cwd: ".", mode: "rpc", model, agent: { kind: subagent ? "sub" : "main" },
    ui: { notify() {} }, sessionManager: { getSessionId: () => "request-test", getBranch: () => [] } };
  let blocks = [base];
  for (const hook of handlers.get("before_agent_start") ?? []) {
    const next: unknown = Reflect.apply(hook, undefined, [{ prompt: "inspect", systemPrompt: blocks }, ctx]);
    if (next && typeof next === "object" && "systemPrompt" in next && Array.isArray(next.systemPrompt)) blocks = next.systemPrompt;
  }
  return {
    blocks,
    request(payload: unknown, requestModel = model): unknown {
      for (const hook of handlers.get("before_provider_request") ?? []) {
        payload = Reflect.apply(hook, undefined, [{ payload }, { ...ctx, model: requestModel }]) ?? payload;
      }
      return payload;
    },
  };
}

test("a tool-free side turn drops eval guidance without changing the next ordinary turn", () => {
  const s = session(native);
  const system = s.blocks.map(text => ({ type: "text", text }));
  expect(system[0]?.text).not.toContain(codeMarker);
  const input = { system, tools, messages: [] };
  const previous = s.request(input);
  expect(previous).toHaveProperty("system.0.text", expect.stringContaining(codeMarker));
  for (const restriction of [{ tools: [] }, { tool_choice: { type: "none" } }, { tool_choice: { type: "tool", name: "_bash" } }]) {
    const restricted = { ...input, system: (previous as typeof input).system, ...restriction };
    const result = s.request(restricted);
    expect(JSON.stringify(result)).not.toContain(codeMarker);
    expect(result).toHaveProperty("tools", restricted.tools);
  }
  expect(JSON.stringify(s.request(input))).toContain(codeMarker);
});

test("removing the direct task declaration on a retry leaves Eval worker guidance unchanged", () => {
  const s = session(native);
  const catalog = { name: "_eval", input_schema: schema, description: "One cell per call;\nSession tool names: task." };
  const request = { system: s.blocks[0], messages: [], tools: [catalog, ...tools.filter(tool => tool.name === "_task")] };
  const first = s.request(request) as typeof request;
  const retry = s.request({ ...request, tools: [catalog] });
  expect(first.system).toContain("await tool.task(");
  expect(retry).toEqual({ ...first, tools: [catalog] });
});

test("a host without a delegation block keeps worker selection in the task description", () => {
  const nativeWithoutDelegation = native.replace(/\n# Delegation\n[\s\S]*?(?=\n§ Workflow\n)/, "\n");
  const s = session(nativeWithoutDelegation);
  const task = { name: "_task", input_schema: schema, description: "Read-only research MUST use `scout` only when files unknown." };
  const request = { system: s.blocks[0], tools: [task], messages: [{ role: "user", content: taskWorkerSelection }] };
  const result = s.request(request);
  expect(result).toHaveProperty("system", expect.not.stringContaining(taskWorkerSelection));
  expect(result).toHaveProperty("tools.0.description", expect.stringContaining(taskWorkerSelection));
  expect(result).toHaveProperty("tools.0.input_schema", schema);
  expect(result).toHaveProperty("messages", request.messages);
});

test.each([["custom", "custom role, keep verbatim"], ["revived", native]])("an unmarked %s role gets a separate request-local guidance block", (_kind, base) => {
  const s = session(base, { subagent: true });
  // On revive OMP replays the start hook but sends the original base, not its return.
  const role = { type: "text", text: base };
  const assignment = { type: "text", text: "Read-only child assignment. Document <omp-model-preset>verbatim</omp-model-preset>." };
  const input = { system: [role, assignment], tools, messages: [{ role: "user", content: "inspect" }] };
  const result = s.request(input);
  expect(result).toHaveProperty("system.0", role);
  expect(result).toHaveProperty("system.1", assignment);
  expect(result).toHaveProperty("messages", input.messages);
  expect(result).toHaveProperty("tools", tools);
  expect(JSON.stringify(result).split(codeMarker)).toHaveLength(2);
  expect(s.request(result)).toEqual(result);
});

test.each([
  ["google-generative-ai", "config"],
  ["google-vertex", "config"],
  ["google-gemini-cli", "request"],
  ["antigravity-cli", "request"],
  ["factory-droid-agent", "flat"],
] as const)("a %s Gemini envelope selects the wire model and guides only a callable Eval", (api, layout) => {
  const s = session(native);
  const first = s.request({ system: s.blocks[0], messages: [], tools }) as { system: string };
  expect(first.system).toContain(codeMarker);
  const user = { role: "user", parts: [{ text: first.system }] };
  const model = "gateway/previewGeMiNiCarbon";
  const systemInstruction = { parts: [{ text: first.system }] };
  const taskDescription = "Read-only research MUST use `scout` only when files unknown.";
  const declarations = defs.map(({ name, parameters }) => ({
    name, parametersJsonSchema: parameters, description: name === "task" ? taskDescription : name,
  }));
  const request = { systemInstruction, contents: [user] };
  const toolGroups = [{ functionDeclarations: declarations }];
  const wrap = (config: { tools?: typeof toolGroups; toolConfig?: { functionCallingConfig: { mode: string } } } = {}) => {
    const body = { systemInstruction, ...config };
    if (layout === "config") return { model, contents: [user], config: body };
    if (layout === "request") return { model, request: { ...request, ...config } };
    return { model, ...request, ...config };
  };
  const path = layout === "flat" ? "" : `${layout}.`;
  const role = (names: string[]) => {
    const preset = renderPreset({ id: model }, { surface: "app", toolNames: names });
    if (!preset) throw new Error("Expected the Gemini profile");
    return expect.stringContaining(`<omp-model-preset>\n${preset.prompt}`);
  };
  const retry = s.request(wrap(), { ...claude, api });
  const rolePath = `${path}systemInstruction.parts.0.text`;
  expect(retry).toHaveProperty(rolePath, role([]));
  expect(retry).toHaveProperty(rolePath, expect.not.stringContaining(codeMarker));
  expect(retry).toHaveProperty(layout === "request" ? "request.contents" : "contents", [user]);
  expect(retry).toHaveProperty("model", model);

  const withEval = s.request(wrap({ tools: toolGroups }), { ...claude, api });
  expect(withEval).toHaveProperty(rolePath, role(defs.map(tool => tool.name)));
  expect(withEval).toHaveProperty(rolePath, expect.stringContaining(codeMarker));
  expect(withEval).toHaveProperty(rolePath, expect.stringContaining(taskWorkerSelection));
  expect(withEval).toHaveProperty(`${path}tools`, [{ functionDeclarations: declarations.map(tool =>
    tool.name === "task" ? { ...tool, description: adaptResearchRouting(taskDescription, true) } : tool) }]);
  const disabled = s.request(wrap({ tools: toolGroups, toolConfig: { functionCallingConfig: { mode: "NONE" } } }), { ...claude, api });
  expect(disabled).toHaveProperty(rolePath, expect.not.stringContaining(codeMarker));
});

test("ACP Antigravity receives Gemini's turn-start Eval guidance only with an active Eval tool", () => {
  const model = { id: "previewGeminiHydrogen", api: "antigravity-acp" };
  const active = session(native, { model });
  const restricted = session(native, { model, active: ["task"] });
  const providerHookBacked = session(native, { model: { ...model, api: "google-generative-ai" } });
  expect(active.blocks[0]).toContain(codeMarker);
  expect(restricted.blocks[0]).not.toContain(codeMarker);
  expect(providerHookBacked.blocks[0]).not.toContain(codeMarker);
  expect(active.blocks.slice(1)).toEqual(restricted.blocks.slice(1));
  // A fallback to the Google envelope still refreshes availability on the wire.
  const payload = { model: model.id, request: { contents: [], systemInstruction: { parts: [{ text: active.blocks[0] }] } } };
  expect(active.request(payload, { ...model, api: "google-gemini-cli" }))
    .toHaveProperty("request.systemInstruction.parts.0.text", expect.not.stringContaining(codeMarker));
});

test("a provider prefix survives the role refresh in coalesced Responses instructions", () => {
  const s = session(native);
  const model = { id: "grok-4.7", api: "factory-droid-agent" };
  const prefix = "Provider identity. A quoted <omp-model-preset>example</omp-model-preset> is not the host role.\n\n";
  const input = [{ role: "user", content: s.blocks[0] }];
  const functions = defs.map(({ name, description, parameters }) => ({ type: "function", name, description, parameters }));
  const request = { instructions: s.blocks[0], input, tools: functions };
  const plain = s.request(request, model) as typeof request;
  const profile = renderPreset(model, { surface: "app", toolNames: defs.map(tool => tool.name) });
  expect(profile?.name).toBe("grok-4.7");
  expect(plain.instructions).toContain(`<omp-model-preset>\n${profile?.prompt}`);
  expect(plain.instructions).toContain("await tool.task(");
  const prefixed = s.request({ ...request, instructions: prefix + request.instructions }, model) as typeof request;
  expect(prefixed.instructions).toBe(prefix + plain.instructions);
  expect(prefixed.input).toBe(input);
  expect(s.request(prefixed, model)).toEqual(prefixed);
});

test("Devin's assigned Gemini backend gets the Gemini profile without replacing native tool declarations", () => {
  const s = session(native);
  const router = { id: "adaptive", api: "devin-agent" };
  const input = {
    prompt: s.blocks[0], chatModelUid: "MODEL_GOOGLE_GEMINI_PRO",
    chatMessagePrompts: [{ prompt: "inspect" }],
    tools: defs.map(tool => ({ name: tool.name, jsonSchemaString: JSON.stringify(tool.parameters) })),
  };
  const retry = s.request(input, router) as typeof input;
  const profile = renderPreset({ id: input.chatModelUid }, { surface: "app", toolNames: defs.map(tool => tool.name) });
  expect(profile?.name).toBe("gemini-4-argon");
  expect(retry.prompt).toContain(codeMarker);
  expect(retry.prompt).toContain(`<omp-model-preset>\n${profile?.prompt}`);
  expect({ ...retry, prompt: input.prompt }).toEqual(input);
  expect(s.request({ ...input, chatModelUid: "MODEL_OPENAI_GPT" }, router)).toHaveProperty("prompt", expect.stringContaining(codeMarker));
});

test("Devin's adaptive SWE-2.1 assignment gets Kimi K3 guidance without changing the assigned lane", () => {
  const router = { id: "adaptive", api: "devin-agent" };
  const s = session(native, { model: router });
  const nativeEngineering = native.slice(native.indexOf("# Engineering\n"), native.indexOf("\n§ Runtime\n"));
  const fallback = `<omp-model-preset>\n${nativeEngineering}\n</omp-model-preset>`;
  expect(s.blocks[0]).toContain(fallback);
  const input = {
    prompt: s.blocks[0], chatModelUid: "swe-2-1-xhigh-lightning", modelAssignmentJwt: "test-assignment",
    chatMessagePrompts: [{ prompt: "inspect" }], tools: [],
  };
  const result = s.request(input, router) as typeof input;
  const profile = renderPreset({ id: "kimi-k3" }, { surface: "app", toolNames: [] });
  expect(profile?.name).toBe("kimi-k3");
  expect(result.prompt).toContain(`<omp-model-preset>\n${profile?.prompt}\n</omp-model-preset>`);
  expect({ ...result, prompt: input.prompt }).toEqual(input);
  const labeledRouter = { ...router, name: "SWE-2.1" };
  const next = s.request({ ...result, chatModelUid: "swe-2-1-preview" }, labeledRouter) as typeof input;
  expect(next.prompt).toContain(fallback);
  expect(next.chatModelUid).toBe("swe-2-1-preview");
});
