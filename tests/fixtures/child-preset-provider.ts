import { strict as assert } from "node:assert";
import { taskWorkerSelection } from "../../src/request/host";
import installPreset from "../../index";

export const provider = "omo-child-preset-probe";
export const childModels = { task: "gpt-6.1-terra", sonic: "claude-haiku-5.5", scout: "gemini-4-hydrogen" } as const;
export const parentModel = "gpt-6.1-sol";
type ToolSchema = { properties?: Record<string, ToolSchema>; items?: ToolSchema; required?: string[] };
type WireTool = { type: string; function: { name: string; description?: string; parameters: ToolSchema } };
export type Payload = { model: string; messages: Array<{ role: string; content?: unknown; tool_call_id?: string }>; tools?: WireTool[] };

export function systemText(body: Payload): string {
  return body.messages.filter(message => message.role === "system" || message.role === "developer").map(message => {
    if (typeof message.content === "string") return message.content;
    assert(Array.isArray(message.content), "system content must be string or text blocks");
    return message.content.map((block: { type: string; text?: string }) => {
      assert.equal(block.type, "text");
      return block.text ?? "";
    }).join("\n");
  }).join("\n");
}

export function assertParentRouting(request: Payload): void {
  const system = systemText(request);
  assert(system.includes("<omp-ulw-policy>"), "parent must actually activate SUPER for the inheritance test");
  const delegationPolicy = /(?:^|\n)# Delegation\n[\s\S]*?(?=\n(?:# |[§⁂] )|$)/.exec(system)?.[0];
  assert(delegationPolicy?.includes(taskWorkerSelection), "worker selection must reach the parent in the system delegation policy, not only in tool help");
  const taskDescription = request.tools?.find(tool => tool.function.name === "task")?.function.description;
  assert(taskDescription && !taskDescription.includes(taskWorkerSelection), "task help must not repeat the worker selection already delivered in the system policy");
  assert(taskDescription.includes("Supply the scope and trust boundaries."), "task help must retain specialist-specific briefing guidance");
}

export interface Observation {
  phase: "before" | "after";
  session: string;
  kind: string;
  name?: string;
  model: { provider: string; id: string; name: string };
  blocks: string[];
  tools: string[];
  prompt: string;
}
interface Context {
  agent: { kind: string; name?: string };
  model: Observation["model"];
  sessionManager: { getSessionId(): string };
}
interface FixtureApi {
  registerProvider(name: string, config: unknown): void;
  getActiveTools(): string[];
  on(event: "before_agent_start", handler: (event: { systemPrompt: string[]; prompt: string }, ctx: Context) => Promise<void>): void;
  on(event: "before_subagent_spawn", handler: (event: { agent: string }) => { model: string }): void;
}

// One factory brackets the real extension in registration order, in every native session.
// No production role, tool, or prompt is overridden by the fixture.
export default async function childPresetFixture(api: Parameters<typeof installPreset>[0] & FixtureApi): Promise<void> {
  const base = process.env.OMO_CHILD_PRESET_BASE_URL;
  if (!base || new URL(base).hostname !== "127.0.0.1") throw new Error("Child probe requires its loopback provider");
  api.registerProvider(provider, {
    baseUrl: `${base}/v1`, apiKey: "local-test-only", api: "openai-completions",
    models: [parentModel, ...Object.values(childModels)].map(id => ({
      id, name: id, api: "openai-completions", baseUrl: `${base}/v1`,
      reasoning: false, input: ["text"], contextWindow: 131072, maxTokens: 1024,
      cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0 },
    })),
  });
  api.on("before_subagent_spawn", event => {
    if (!(event.agent in childModels)) throw new Error(`Unexpected child agent: ${event.agent}`);
    return { model: `${provider}/${childModels[event.agent as keyof typeof childModels]}` };
  });
  const observe = (phase: Observation["phase"]) => async (event: { systemPrompt: string[]; prompt: string }, ctx: Context) => {
    if (ctx.model.provider !== provider) throw new Error(`Nonlocal model selected: ${ctx.model.provider}/${ctx.model.id}`);
    const observation: Observation = {
      phase, session: ctx.sessionManager.getSessionId(), kind: ctx.agent.kind, name: ctx.agent.name,
      model: { provider: ctx.model.provider, id: ctx.model.id, name: ctx.model.name },
      blocks: [...event.systemPrompt], tools: [...api.getActiveTools()], prompt: event.prompt,
    };
    const response = await fetch(`${base}/observe`, { method: "POST", body: JSON.stringify(observation) });
    if (!response.ok) throw new Error(`Probe observer failed: ${response.status}`);
  };
  api.on("before_agent_start", observe("before"));
  await installPreset(api);
  api.on("before_agent_start", observe("after"));
}
